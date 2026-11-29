package cz.tkkoskovi.sal

import android.content.Intent

// Made-up data are only in the debug build (src/debug).
object Demo {
    fun start(intent: Intent?) = Unit

    fun update(): AppUpdate? = null

    fun response(method: String, path: String): String? = null
}
