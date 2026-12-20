@file:Suppress("unused", "UNUSED_PARAMETER")

package org.jsoup

import org.jsoup.nodes.Document

object Jsoup {
    @JvmStatic
    fun parse(html: String): Document = Document()

    @JvmStatic
    fun parse(html: String, baseUri: String): Document = Document()

    @JvmStatic
    fun parseBodyFragment(html: String): Document = Document()
}
