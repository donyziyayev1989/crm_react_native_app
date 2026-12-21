// TinyASR C API -> JNI (expo.modules.tinyasr.TinyAsrNative). Obyektlar jlong handle sifatida uzatiladi.
#include <jni.h>
#include <stdlib.h>
#include <time.h>
#include "tinyasr.h"

#define FN(name) Java_expo_modules_tinyasr_TinyAsrNative_##name

static double mono_clock(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (double)ts.tv_sec + (double)ts.tv_nsec / 1e9;
}

static jstring str(JNIEnv *env, const char *s) { return s ? (*env)->NewStringUTF(env, s) : NULL; }

JNIEXPORT jlong JNICALL FN(load)(JNIEnv *env, jclass cls, jstring asrPath, jstring vadPath, jint threads,
                                 jobjectArray errOut) {
  const char *asr = (*env)->GetStringUTFChars(env, asrPath, NULL);
  const char *vad = vadPath ? (*env)->GetStringUTFChars(env, vadPath, NULL) : NULL;
  char err[512] = {0};
  tinyasr_models *m = tinyasr_load_file(asr, vad, err, sizeof err);
  (*env)->ReleaseStringUTFChars(env, asrPath, asr);
  if (vad) (*env)->ReleaseStringUTFChars(env, vadPath, vad);
  if (!m && errOut) (*env)->SetObjectArrayElement(env, errOut, 0, (*env)->NewStringUTF(env, err));
  if (m && threads > 1) tinyasr_set_threads(m, (uint32_t)threads);
  return (jlong)(intptr_t)m;
}

JNIEXPORT void JNICALL FN(free)(JNIEnv *env, jclass cls, jlong m) { tinyasr_free((tinyasr_models *)(intptr_t)m); }

JNIEXPORT jint JNICALL FN(chunkMs)(JNIEnv *env, jclass cls, jlong m) {
  return (jint)tinyasr_chunk_ms((tinyasr_models *)(intptr_t)m);
}

JNIEXPORT jstring JNICALL FN(langs)(JNIEnv *env, jclass cls, jlong m) {
  const tinyasr_models *mm = (const tinyasr_models *)(intptr_t)m;
  uint32_t n = tinyasr_lang_count(mm);
  char buf[512] = {0};
  size_t pos = 0;
  for (uint32_t i = 0; i < n; i++) {
    const char *l = tinyasr_lang(mm, i);
    for (const char *p = l; p && *p && pos < sizeof buf - 2; p++) buf[pos++] = *p;
    if (i + 1 < n && pos < sizeof buf - 2) buf[pos++] = ',';
  }
  return (*env)->NewStringUTF(env, buf);
}

JNIEXPORT jlong JNICALL FN(sessionNew)(JNIEnv *env, jclass cls, jlong m, jstring langs) {
  const char *l = langs ? (*env)->GetStringUTFChars(env, langs, NULL) : NULL;
  tinyasr_session *s = tinyasr_session_new((const tinyasr_models *)(intptr_t)m, l, NULL, mono_clock, 0, 0);
  if (l) (*env)->ReleaseStringUTFChars(env, langs, l);
  return (jlong)(intptr_t)s;
}

JNIEXPORT jstring JNICALL FN(sessionPush)(JNIEnv *env, jclass cls, jlong s, jfloatArray pcm, jint n) {
  jfloat *buf = (*env)->GetFloatArrayElements(env, pcm, NULL);
  const char *out = tinyasr_session_push((tinyasr_session *)(intptr_t)s, buf, (size_t)n);
  (*env)->ReleaseFloatArrayElements(env, pcm, buf, JNI_ABORT);
  return str(env, out);
}

JNIEXPORT jstring JNICALL FN(sessionFinish)(JNIEnv *env, jclass cls, jlong s) {
  return str(env, tinyasr_session_finish((tinyasr_session *)(intptr_t)s));
}

JNIEXPORT void JNICALL FN(sessionSetContext)(JNIEnv *env, jclass cls, jlong s, jstring title) {
  const char *t = title ? (*env)->GetStringUTFChars(env, title, NULL) : NULL;
  tinyasr_session_set_context((tinyasr_session *)(intptr_t)s, t, NULL, NULL, 0);
  if (t) (*env)->ReleaseStringUTFChars(env, title, t);
}

JNIEXPORT void JNICALL FN(sessionFree)(JNIEnv *env, jclass cls, jlong s) {
  tinyasr_session_free((tinyasr_session *)(intptr_t)s);
}
