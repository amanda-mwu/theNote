# WorkManager and its database make these by name. Its own rules keep the classes but not their constructors, and then R8 removes those:
# the app ends at its start.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }
-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
