# R8 for the release and Google Play builds. The libraries (OkHttp, Firebase,
# Compose, Glance, kotlinx.serialization) bring their own rules; these only
# make sure the app's own @Serializable models keep their generated serializers.

-keepattributes *Annotation*, InnerClasses, Signature, SourceFile, LineNumberTable
-renamesourcefileattribute SourceFile
-dontnote kotlinx.serialization.**

-keepclassmembers @kotlinx.serialization.Serializable class cz.tkkoskovi.sal.** {
    *** Companion;
    *** INSTANCE;
    kotlinx.serialization.KSerializer serializer(...);
}
-keepclasseswithmembers class cz.tkkoskovi.sal.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class cz.tkkoskovi.sal.**$$serializer { *; }
