@file:Suppress("unused", "UNUSED_PARAMETER")

package kotlinx.serialization

@Target(
    AnnotationTarget.CLASS,
    AnnotationTarget.PROPERTY,
    AnnotationTarget.TYPE,
)
annotation class Serializable

@Target(AnnotationTarget.PROPERTY, AnnotationTarget.FIELD)
annotation class SerialName(val value: String)

@Target(AnnotationTarget.PROPERTY, AnnotationTarget.FIELD)
annotation class Transient
