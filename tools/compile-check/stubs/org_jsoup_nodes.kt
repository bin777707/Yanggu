@file:Suppress("unused", "UNUSED_PARAMETER")

package org.jsoup.nodes

open class Node {
    open fun attr(name: String): String = ""
    open fun absUrl(name: String): String = ""
    open fun parent(): Node? = null
}

open class Element : Node() {
    open fun select(css: String): Elements = Elements()
    open fun selectFirst(css: String): Element? = null
    open fun text(): String = ""
    open fun ownText(): String = ""
    open fun html(): String = ""
    open fun outerHtml(): String = ""
    open fun tagName(): String = ""
    open fun className(): String = ""
    open fun hasAttr(name: String): Boolean = false
}

open class Document : Element() {
    open fun title(): String = ""
    open fun body(): Element = Element()
    open fun location(): String = ""
}

class Elements : java.util.ArrayList<Element>() {
    fun first(): Element? = if (isEmpty()) null else get(0)
    fun last(): Element? = if (isEmpty()) null else get(size - 1)
}
