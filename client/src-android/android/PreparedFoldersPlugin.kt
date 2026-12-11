package com.rzru.nightingale.player

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

@InvokeArg
class FolderSongArgs {
  var index: Int = -1
  var names: Array<String> = emptyArray()
}

private data class FolderDocument(val uri: Uri, val name: String, val folder: String)

@TauriPlugin
class PreparedFoldersPlugin(private val activity: Activity) : Plugin(activity) {
  private val executor = Executors.newSingleThreadExecutor()
  private var documents = listOf<FolderDocument>()
  private val staging get() = File(activity.cacheDir, "prepared-folder")

  @Command
  fun pickFolder(invoke: Invoke) {
    documents = emptyList()
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    startActivityForResult(invoke, intent, "folderSelected")
  }

  @ActivityCallback
  fun folderSelected(invoke: Invoke, result: ActivityResult) {
    val tree = result.data?.data
    if (result.resultCode != Activity.RESULT_OK || tree == null) {
      invoke.resolve(JSObject().put("songs", JSArray()))
      return
    }
    executor.execute {
      try {
        val found = mutableListOf<FolderDocument>()
        val root = DocumentsContract.getTreeDocumentId(tree)
        val rootUri = DocumentsContract.buildDocumentUriUsingTree(tree, root)
        var rootName = ""
        activity.contentResolver.query(rootUri, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { cursor ->
          if (cursor.moveToFirst()) rootName = cursor.getString(0)
        }
        scan(tree, root, rootName, 0, found, mutableSetOf())
        documents = found
        val songs = JSArray()
        found.forEachIndexed { index, document ->
          if (document.name.substringAfterLast('.', "").lowercase() in setOf("nge", "txt", "usdx")) {
            songs.put(JSObject().put("index", index).put("name", document.name).put("folder", document.folder))
          }
        }
        invoke.resolve(JSObject().put("songs", songs))
      } catch (_: Exception) {
        documents = emptyList()
        invoke.reject("Could not read the selected folder. Check its access and choose a smaller folder if it has more than 10000 files.")
      }
    }
  }

  private fun scan(tree: Uri, parent: String, folder: String, depth: Int, found: MutableList<FolderDocument>, visited: MutableSet<String>) {
    if (depth > 32 || !visited.add(parent)) throw IOException("Invalid folder tree")
    val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parent)
    val columns = arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE)
    val cursor = activity.contentResolver.query(children, columns, null, null, null) ?: throw IOException("Folder unavailable")
    cursor.use {
      while (it.moveToNext()) {
        if (visited.size + found.size >= 10000) throw IOException("Folder too large")
        val id = it.getString(0)
        val name = it.getString(1)
        if (!safeName(name)) continue
        if (it.getString(2) == DocumentsContract.Document.MIME_TYPE_DIR) {
          scan(tree, id, "$folder/$name", depth + 1, found, visited)
        } else {
          found.add(FolderDocument(DocumentsContract.buildDocumentUriUsingTree(tree, id), name, folder))
        }
      }
    }
  }

  private fun safeName(name: String): Boolean = name.isNotEmpty() && name.length <= 240 && !name.startsWith('.') && name != "song.json" && name.none { it.isISOControl() || it in "/\\:" }

  private fun copy(document: FolderDocument, maximum: Long): Long {
    if (!safeName(document.name)) throw IOException("Invalid filename")
    val input = activity.contentResolver.openInputStream(document.uri) ?: throw IOException("File unavailable")
    return input.use { source ->
      File(staging, document.name).outputStream().use { destination ->
        val buffer = ByteArray(256 * 1024)
        var written = 0L
        while (true) {
          val count = source.read(buffer)
          if (count < 0) break
          written += count
          if (written > maximum) throw IOException("Song too large")
          destination.write(buffer, 0, count)
        }
        if (written == 0L) throw IOException("Empty file")
        written
      }
    }
  }

  @Command
  fun stageDescriptor(invoke: Invoke) {
    val args = invoke.parseArgs(FolderSongArgs::class.java)
    executor.execute {
      try {
        val document = documents.getOrNull(args.index) ?: throw IOException("Selection expired")
        if (!staging.deleteRecursively() || !staging.mkdirs()) throw IOException("Storage unavailable")
        val maximum = if (document.name.endsWith(".nge", true)) 1024L * 1024 * 1024 else 2L * 1024 * 1024
        copy(document, maximum)
        invoke.resolve(JSObject().put("directory", staging.absolutePath))
      } catch (_: Exception) {
        invoke.reject("Could not copy this song. Check its files, folder access and free storage.")
      }
    }
  }

  @Command
  fun stageMedia(invoke: Invoke) {
    val args = invoke.parseArgs(FolderSongArgs::class.java)
    executor.execute {
      try {
        val descriptor = documents.getOrNull(args.index) ?: throw IOException("Selection expired")
        if (args.names.size > 64) throw IOException("Too many files")
        var total = File(staging, descriptor.name).length()
        for (name in args.names) {
          if (name == descriptor.name) continue
          val matches = documents.filter { it.folder == descriptor.folder && it.name == name }
          if (matches.size != 1) throw IOException("Missing or ambiguous media")
          total += copy(matches.single(), 1024L * 1024 * 1024 - total)
        }
        invoke.resolve()
      } catch (_: Exception) {
        invoke.reject("A referenced media file is missing, too large or could not be copied.")
      }
    }
  }

  @Command
  fun clear(invoke: Invoke) {
    executor.execute {
      documents = emptyList()
      if (staging.deleteRecursively()) invoke.resolve() else invoke.reject("Could not clean up the folder import.")
    }
  }
}
