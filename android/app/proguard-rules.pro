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

# WorkManager (comes with the widget, Glance) creates these by reflection; from
# version 9 of the Android plugin "-keep class" alone no longer keeps their
# constructor and the app would crash right at its start.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }
