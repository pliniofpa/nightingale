package com.rzru.nightingale.player

import android.app.Activity
import android.net.ConnectivityManager
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.net.Inet4Address
import java.net.NetworkInterface

@TauriPlugin
class RemoteNetworkPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun network(invoke: Invoke) {
    val connectivity = activity.getSystemService(ConnectivityManager::class.java)
    val active = connectivity.getLinkProperties(connectivity.activeNetwork)?.linkAddresses
      ?.firstOrNull { it.address is Inet4Address && !it.address.isLoopbackAddress }?.address?.hostAddress
    val wifi = NetworkInterface.getNetworkInterfaces()?.toList()
      ?.filter { it.isUp && it.name.startsWith("wlan") }
      ?.flatMap { it.inetAddresses.toList() }
      ?.firstOrNull { it is Inet4Address && !it.isLoopbackAddress }?.hostAddress
    val metrics = activity.resources.displayMetrics
    invoke.resolve(JSObject().put("address", wifi ?: active)
      .put("inchCssPx", (metrics.xdpi / metrics.density).toDouble()))
  }
}
