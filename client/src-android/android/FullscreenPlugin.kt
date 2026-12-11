package com.rzru.nightingale.player

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class FullscreenArgs {
  var enabled: Boolean? = null
}

@TauriPlugin
class FullscreenPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun fullscreen(invoke: Invoke) {
    val args = invoke.parseArgs(FullscreenArgs::class.java)
    activity.runOnUiThread {
      val player = activity as MainActivity
      args.enabled?.let { player.updateFullscreen(it) }
      invoke.resolve(JSObject().put("enabled", player.fullscreen))
    }
  }
}
