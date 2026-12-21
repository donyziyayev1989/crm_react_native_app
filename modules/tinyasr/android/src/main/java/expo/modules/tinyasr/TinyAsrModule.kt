package expo.modules.tinyasr

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.GZIPInputStream

private const val SAMPLE_RATE = 16000
private const val TAG = "TinyAsr"
private const val MODEL_BASE = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models"

/**
 * Qurilmadagi o'zbekcha nutqni tanish (TinyASR). Modellar birinchi `prepare()` da yuklab olinib
 * filesDir/tinyasr ga ochiladi (~35 MB). Mikrofon ruxsatini JS tomoni so'raydi.
 * Hodisalar: onProgress { progress: 0..1 }, onPartial { text } — jonli matn (tasdiqlangan + oraliq so'zlar).
 */
class TinyAsrModule : Module() {
  private var models = 0L
  private var langs: String? = null
  private var session = 0L
  private var recorder: AudioRecord? = null
  private var worker: Thread? = null
  @Volatile private var running = false
  private val committed = StringBuilder()
  private var partial = ""
  private val lock = Any()

  private val context get() = appContext.reactContext ?: throw CodedException("Kontekst yo'q")
  private val dir get() = File(context.filesDir, "tinyasr").apply { mkdirs() }

  override fun definition() = ModuleDefinition {
    Name("TinyAsr")
    Events("onProgress", "onPartial")

    AsyncFunction("isModelReady") { modelFiles().all { it.exists() } }

    AsyncFunction("prepare") {
      if (models != 0L) return@AsyncFunction null
      val files = listOf("uz.tzf", "silero_vad.onnx")
      files.forEachIndexed { i, name ->
        val f = File(dir, name)
        if (!f.exists()) download("$MODEL_BASE/$name.gz", f) { p ->
          sendEvent("onProgress", mapOf("progress" to (i + p) / files.size))
        }
      }
      val err = arrayOfNulls<String>(1)
      val threads = Runtime.getRuntime().availableProcessors().coerceIn(1, 4)
      val m = TinyAsrNative.load(File(dir, "uz.tzf").path, File(dir, "silero_vad.onnx").path, threads, err)
      if (m == 0L) {
        modelFiles().forEach { it.delete() } // buzilgan fayl bo'lsa keyingi safar qayta yuklansin
        throw CodedException("Model yuklanmadi: ${err[0]}")
      }
      models = m
      // Lotin yozuvi: "uz" (bo'lmasa modeldagi birinchi uz* kodi)
      val all = TinyAsrNative.langs(m).split(',').filter { it.isNotBlank() }
      langs = all.firstOrNull { it.equals("uz", true) } ?: all.firstOrNull { it.startsWith("uz", true) }
      Log.d(TAG, "model langs=$all, using=$langs, chunkMs=${TinyAsrNative.chunkMs(m)}")
      sendEvent("onProgress", mapOf("progress" to 1.0))
      null
    }

    AsyncFunction("start") { contextWords: String? ->
      if (models == 0L) throw CodedException("Avval prepare() chaqiring")
      if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) !=
        PackageManager.PERMISSION_GRANTED
      ) throw CodedException("Mikrofon ruxsati berilmagan")
      stopRecording()
      synchronized(lock) {
        committed.clear(); partial = ""
        if (session != 0L) TinyAsrNative.sessionFree(session)
        session = TinyAsrNative.sessionNew(models, langs)
        if (!contextWords.isNullOrBlank()) TinyAsrNative.sessionSetContext(session, contextWords)
      }
      startRecording()
      null
    }

    AsyncFunction("stop") {
      stopRecording()
      synchronized(lock) {
        if (session != 0L) {
          apply(TinyAsrNative.sessionFinish(session))
          TinyAsrNative.sessionFree(session)
          session = 0L
        }
        partial = ""
        committed.toString().trim()
      }
    }

    OnDestroy {
      stopRecording()
      synchronized(lock) {
        if (session != 0L) TinyAsrNative.sessionFree(session)
        session = 0L
        if (models != 0L) TinyAsrNative.free(models)
        models = 0L
      }
    }
  }

  private fun modelFiles() = listOf(File(dir, "uz.tzf"), File(dir, "silero_vad.onnx"))

  private fun download(url: String, dest: File, onProgress: (Double) -> Unit) {
    val tmp = File(dest.path + ".part")
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 15000
    conn.readTimeout = 30000
    conn.instanceFollowRedirects = true
    try {
      if (conn.responseCode !in 200..299) throw CodedException("Model yuklab bo'lmadi (${conn.responseCode})")
      val total = conn.contentLengthLong.takeIf { it > 0 }
      var read = 0L
      val counting = object : java.io.FilterInputStream(conn.inputStream) {
        override fun read(b: ByteArray, off: Int, len: Int): Int {
          val n = super.read(b, off, len)
          if (n > 0 && total != null) { read += n; onProgress(read.toDouble() / total) }
          return n
        }
      }
      GZIPInputStream(counting.buffered()).use { input -> tmp.outputStream().use { input.copyTo(it, 1 shl 16) } }
      if (!tmp.renameTo(dest)) throw CodedException("Model faylini saqlab bo'lmadi")
    } finally {
      conn.disconnect()
      tmp.delete()
    }
  }

  @SuppressLint("MissingPermission")
  private fun startRecording() {
    val chunk = SAMPLE_RATE * TinyAsrNative.chunkMs(models).coerceAtLeast(20) / 1000
    val minBuf = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT)
    val rec = AudioRecord(
      MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_FLOAT, maxOf(minBuf, chunk * 4 * 4),
    )
    if (rec.state != AudioRecord.STATE_INITIALIZED) {
      rec.release()
      throw CodedException("Mikrofonni ochib bo'lmadi")
    }
    recorder = rec
    running = true
    rec.startRecording()
    worker = Thread({
      val buf = FloatArray(chunk)
      var peak = 0f
      var samples = 0
      while (running) {
        val n = rec.read(buf, 0, chunk, AudioRecord.READ_BLOCKING)
        if (n <= 0) {
          Log.w(TAG, "AudioRecord.read=$n")
          continue
        }
        for (k in 0 until n) peak = maxOf(peak, kotlin.math.abs(buf[k]))
        samples += n
        if (samples >= SAMPLE_RATE) { // har soniyada: 0.0 bo'lsa mikrofon jim (emulyatorda host mic o'chiq)
          Log.d(TAG, "audio peak=%.4f".format(peak))
          peak = 0f; samples = 0
        }
        val json = synchronized(lock) { if (session == 0L) null else TinyAsrNative.sessionPush(session, buf, n) }
        if (!json.isNullOrEmpty() && json != "[]") Log.d(TAG, "events: ${json.take(300)}")
        val changed = synchronized(lock) { apply(json) }
        if (changed) sendEvent("onPartial", mapOf("text" to currentText()))
      }
    }, "tinyasr-mic").apply { start() }
  }

  private fun stopRecording() {
    running = false
    worker?.join(2000)
    worker = null
    recorder?.run { runCatching { stop() }; release() }
    recorder = null
  }

  private fun currentText() = synchronized(lock) { (committed.toString() + " " + partial).trim() }

  /** push/finish JSON hodisalarini qo'llaydi. Matn o'zgargan bo'lsa true. */
  private fun apply(json: String?): Boolean {
    if (json.isNullOrEmpty() || json == "[]") return false
    var changed = false
    val events = JSONArray(json)
    for (i in 0 until events.length()) {
      val e = events.getJSONObject(i)
      when (e.optString("type")) {
        "commit" -> { appendWords(committed, e.optJSONArray("words")); partial = ""; changed = true }
        "replace" -> { committed.clear(); appendWords(committed, e.optJSONArray("words")); changed = true }
        "partial" -> {
          val sb = StringBuilder()
          appendWords(sb, e.optJSONArray("open"))
          appendWords(sb, e.optJSONArray("tail"))
          partial = sb.toString().trim()
          changed = true
        }
      }
    }
    return changed
  }

  private fun appendWords(sb: StringBuilder, words: JSONArray?) {
    if (words == null) return
    for (i in 0 until words.length()) {
      val w = words.getJSONObject(i)
      val text = w.optString("text")
      if (text.isEmpty()) continue
      if (sb.isNotEmpty() && !w.optBoolean("join") && !sb.endsWith("\n")) sb.append(' ')
      sb.append(text)
    }
  }
}
