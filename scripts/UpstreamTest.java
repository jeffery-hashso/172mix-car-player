package com.mix172.carplayer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;

/** Desktop JVM smoke test for UpstreamClient (same class shipped in the APK). */
public class UpstreamTest {
    public static void main(String[] args) {
        PrintWriter pw = null;
        try {
            pw = new PrintWriter(new OutputStreamWriter(new FileOutputStream(args.length > 0 ? args[0] : "scripts/upstream-test.out"), "UTF-8"), true);
            boolean ok = true;
            JSONObject charts = new JSONObject(UpstreamClient.getChartTracks("day"));
            JSONArray ct = charts.getJSONArray("tracks");
            pw.println("charts: " + ct.length() + " first=" + (ct.length() > 0 ? ct.getJSONObject(0).getString("name") + " | " + ct.getJSONObject(0).getString("id") : ""));
            ok &= ct.length() > 0;

            JSONObject genre = new JSONObject(UpstreamClient.getGenreTracks("cswq", "new", 1));
            JSONArray gt = genre.getJSONArray("tracks");
            pw.println("genre cswq: " + gt.length() + " hasNext=" + genre.getBoolean("hasNext") + " first=" + (gt.length() > 0 ? gt.getJSONObject(0).getString("name") : ""));
            ok &= gt.length() > 0;

            JSONObject search = new JSONObject(UpstreamClient.getSearchTracks("越鼓", "new", 1));
            pw.println("search 越鼓: total=" + search.getInt("total") + " tracks=" + search.getJSONArray("tracks").length());
            ok &= search.getJSONArray("tracks").length() > 0;

            JSONObject albums = new JSONObject(UpstreamClient.getAlbums("hot", 1));
            JSONArray al = albums.getJSONArray("albums");
            pw.println("albums: " + al.length() + " first=" + (al.length() > 0 ? al.getJSONObject(0).getString("name") + " preview=" + al.getJSONObject(0).getJSONArray("previewTracks").length() : ""));
            ok &= al.length() > 0;

            if (al.length() > 0) {
                JSONObject ad = new JSONObject(UpstreamClient.getAlbumDetail(al.getJSONObject(0).getString("id"), 1));
                pw.println("album detail: name=" + ad.getString("name") + " tracks=" + ad.getJSONArray("tracks").length());
                ok &= ad.getJSONArray("tracks").length() > 0;
            }

            String trackId = ct.getJSONObject(0).getString("id");
            JSONObject detail = UpstreamClient.getTrackDetailJson(trackId);
            String audio = detail.getString("audioUrl");
            pw.println("track " + trackId + ": name=" + detail.getString("name") + " cat=" + detail.getString("category") + " bitrate=" + detail.getString("bitrate") + " audio=" + audio.substring(0, Math.min(60, audio.length())) + " proxy=" + detail.getString("proxyAudioUrl"));
            ok &= audio.startsWith("http") && detail.getString("proxyAudioUrl").equals("/api/audio?id=" + trackId);

            JSONObject empty = new JSONObject(UpstreamClient.getSearchTracks("   ", "new", 1));
            ok &= empty.getInt("total") == 0;

            pw.println("UPSTREAM_JVM_TEST=" + (ok ? "PASS" : "FAIL"));
            pw.close();
            if (!ok) System.exit(1);
        } catch (Throwable t) {
            try {
                if (pw != null) {
                    t.printStackTrace(pw);
                    pw.println("UPSTREAM_JVM_TEST=FAIL");
                    pw.close();
                }
            } catch (Exception ignored) {}
            System.exit(2);
        }
    }
}
