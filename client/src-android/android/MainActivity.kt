package com.rzru.nightingale.player

import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.LinkProperties
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : TauriActivity() {
  var fullscreen = false
    private set
  private var resumed = false
  private val handler = Handler(Looper.getMainLooper())
  private val companionCalls = Executors.newSingleThreadExecutor()
  private val companionPending = AtomicBoolean(false)
  private val renewFullscreen = object : Runnable {
    override fun run() {
      if (!resumed || !fullscreen) return
      companionFullscreen(true)
      handler.postDelayed(this, 1000)
    }
  }

  private var remoteWebView: android.webkit.WebView? = null

  override fun onWebViewCreate(webView: android.webkit.WebView) {
    super.onWebViewCreate(webView)
    remoteWebView = webView
  }

  private val networkChanged = object : ConnectivityManager.NetworkCallback() {
    override fun onLinkPropertiesChanged(network: Network, properties: LinkProperties) { notifyNetworkChanged() }
    override fun onLost(network: Network) { notifyNetworkChanged() }
  }

  private fun notifyNetworkChanged() {
    runOnUiThread {
      remoteWebView?.evaluateJavascript(
        "window.dispatchEvent(new Event('nightingale:network-change'))", null)
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(networkChanged)
    volumeControlStream = AudioManager.STREAM_MUSIC
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

  fun updateFullscreen(enabled: Boolean) {
    fullscreen = enabled
    applyFullscreen()
    updateCompanion()
  }

  private fun applyFullscreen() {
    WindowCompat.getInsetsController(window, window.decorView).apply {
      systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (fullscreen) hide(WindowInsetsCompat.Type.systemBars())
      else show(WindowInsetsCompat.Type.systemBars())
    }
  }

  private fun updateCompanion() {
    handler.removeCallbacks(renewFullscreen)
    if (resumed && fullscreen) renewFullscreen.run() else companionFullscreen(false)
  }

  private fun companionFullscreen(enabled: Boolean) {
    if (Build.MODEL != "wbt1002" || Build.PRODUCT != "rk3326_tgo"
      || !companionPending.compareAndSet(false, true)) return
    companionCalls.execute {
      try {
        contentResolver.call(Uri.parse("content://org.shells1.companion.fullscreen"),
          "fullscreen", if (enabled) "1" else "0", null)
      } catch (_: SecurityException) {
      } catch (_: IllegalArgumentException) {
      } finally {
        companionPending.set(false)
      }
    }
  }

  override fun onResume() {
    super.onResume()
    resumed = true
    applyFullscreen()
    updateCompanion()
  }

  override fun onPause() {
    resumed = false
    updateCompanion()
    super.onPause()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) applyFullscreen()
  }

  override fun onDestroy() {
    remoteWebView = null
    getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(networkChanged)
    handler.removeCallbacks(renewFullscreen)
    companionCalls.shutdown()
    super.onDestroy()
  }
}
