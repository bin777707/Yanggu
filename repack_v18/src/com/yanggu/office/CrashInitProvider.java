package com.yanggu.office;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;

/**
 * High-priority ContentProvider (initOrder=999999) that installs CrashLogger
 * BEFORE any Activity or Service launches — without modifying WPS KApplication bytecode.
 */
public class CrashInitProvider extends ContentProvider {
    @Override
    public boolean onCreate() {
        try {
            CrashLogger.install(getContext());
            CrashLogger.checkpoint("CrashInitProvider.onCreate");
        } catch (Throwable ignored) {
        }
        return true;
    }

    @Override public Cursor query(Uri uri, String[] p, String s, String[] sa, String so) { return null; }
    @Override public String getType(Uri uri) { return null; }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String s, String[] sa) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] sa) { return 0; }
}
