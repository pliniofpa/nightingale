package com.rzru.nightingale.player

import android.app.Activity
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.util.concurrent.Executors

@TauriPlugin
class MicrophoneStatusPlugin(private val activity: Activity) : Plugin(activity) {
  private val executor = Executors.newSingleThreadExecutor()

  @Command
  fun status(invoke: Invoke) {
    executor.execute {
      val shell = Build.MODEL == "wbt1002" && Build.PRODUCT == "rk3326_tgo"
      val audio = activity.getSystemService(AudioManager::class.java)
      val external = audio.getDevices(AudioManager.GET_DEVICES_INPUTS).any {
        it.type in setOf(AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_HEADSET,
          AudioDeviceInfo.TYPE_USB_ACCESSORY, AudioDeviceInfo.TYPE_WIRED_HEADSET,
          AudioDeviceInfo.TYPE_BLUETOOTH_SCO)
      }
      var mic1 = -1
      var mic2 = -1
      var available = false
      if (shell) {
        try {
          activity.contentResolver.query(Uri.parse("content://org.shells1.companion.microphones/status"),
            null, null, null, null)?.use { cursor ->
            if (cursor.moveToFirst() && cursor.getInt(cursor.getColumnIndexOrThrow("version")) == 1) {
              val first = cursor.getInt(cursor.getColumnIndexOrThrow("mic1"))
              val second = cursor.getInt(cursor.getColumnIndexOrThrow("mic2"))
              if (first in -1..1 && second in -1..1) {
                mic1 = first
                mic2 = second
                available = true
              }
            }
          }
        } catch (_: SecurityException) {
          available = false
        } catch (_: IllegalArgumentException) {
          available = false
        }
      }
      invoke.resolve(JSObject().put("shell_s1", shell).put("external_inputs", external)
        .put("provider_available", available).put("mic1", mic1).put("mic2", mic2))
    }
  }
}
