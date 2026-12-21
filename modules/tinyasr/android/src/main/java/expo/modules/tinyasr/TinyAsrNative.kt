package expo.modules.tinyasr

/** tinyasr_jni.c ustidagi yupqa qatlam. Handle'lar (jlong) C obyektlariga ko'rsatkich. */
internal object TinyAsrNative {
  init {
    System.loadLibrary("tinyasr_jni")
  }

  @JvmStatic external fun load(asrPath: String, vadPath: String?, threads: Int, errOut: Array<String?>): Long
  @JvmStatic external fun free(models: Long)
  @JvmStatic external fun chunkMs(models: Long): Int
  @JvmStatic external fun langs(models: Long): String
  @JvmStatic external fun sessionNew(models: Long, langs: String?): Long
  @JvmStatic external fun sessionPush(session: Long, pcm: FloatArray, n: Int): String?
  @JvmStatic external fun sessionFinish(session: Long): String?
  @JvmStatic external fun sessionSetContext(session: Long, title: String?)
  @JvmStatic external fun sessionFree(session: Long)
}
