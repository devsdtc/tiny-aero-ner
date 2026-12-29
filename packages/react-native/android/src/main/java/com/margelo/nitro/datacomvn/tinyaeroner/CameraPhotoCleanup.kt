package com.margelo.nitro.datacomvn.tinyaeroner

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import java.io.File

/**
 * Not a real provider: Android creates it when the process starts, which empties the
 * `DocumentCamera` folder whether or not the JavaScript camera module is ever required.
 */
class CameraPhotoCleanup : ContentProvider() {
  override fun onCreate(): Boolean {
    val cache = context?.cacheDir ?: return true
    File(cache, CAMERA_FOLDER).listFiles()?.forEach { it.delete() }
    return true
  }

  override fun query(uri: Uri, projection: Array<String>?, selection: String?, args: Array<String>?, sort: String?): Cursor? = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, selection: String?, args: Array<String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<String>?) = 0

  companion object {
    const val CAMERA_FOLDER = "tiny-aero-ner-camera"
  }
}
