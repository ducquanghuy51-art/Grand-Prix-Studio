import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,copyFileSync,readdirSync,rmSync} from 'node:fs';
const app='android/app/', main=app+'src/main/', res=main+'res/';
if(!existsSync('android')) execFileSync(process.execPath,['node_modules/@capacitor/cli/bin/capacitor','add','android'],{stdio:'inherit'});
function patch(path,fn){
  const before=readFileSync(path,'utf8'), after=fn(before);
  if(after!==before) writeFileSync(path,after);
}
patch(main+'AndroidManifest.xml',s=>s.includes('android:screenOrientation=')?s:s
  .replace('<application','<uses-feature android:glEsVersion="0x00030000" android:required="true"/>\n    <application android:hardwareAccelerated="true"')
  .replace('<activity','<activity android:screenOrientation="sensorLandscape"')
  .replace(/<uses-permission android:name="android.permission.INTERNET"\s*\/>/,''));
patch(app+'build.gradle',s=>s.replace(/versionCode \d+/,'versionCode 1').replace(/versionName "[^"]*"/,'versionName "1.0.0"'));
for (const dir of readdirSync(res)){
  if(dir.startsWith('mipmap-') && !dir.includes('anydpi')){
    for(const name of ['ic_launcher','ic_launcher_round','ic_launcher_foreground'])
      copyFileSync('public/pwa-maskable-512x512.png',res+dir+'/'+name+'.png');
  }
  if(dir.startsWith('drawable') && existsSync(res+dir+'/splash.png')) rmSync(res+dir+'/splash.png');
}
copyFileSync('public/pwa-192x192.png',res+'drawable/studio_logo.png');
writeFileSync(res+'drawable/splash.xml','<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@color/studio_bg"/><item><bitmap android:gravity="center" android:src="@drawable/studio_logo"/></item></layer-list>');
writeFileSync(res+'values/studio.xml','<resources><color name="studio_bg">#080b10</color></resources>');
patch(res+'values/styles.xml',s=>s.includes('windowSplashScreenBackground')?s:s.replace('<item name="android:background">@drawable/splash</item>','<item name="android:background">@drawable/splash</item><item name="windowSplashScreenBackground">@color/studio_bg</item><item name="windowSplashScreenAnimatedIcon">@drawable/studio_logo</item>'));
const activity=main+'java/com/ducquanghuy51/grandprixstudio/MainActivity.java';
writeFileSync(activity,`package com.ducquanghuy51.grandprixstudio;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import android.content.Context;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.content.pm.ActivityInfo;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Android can ignore orientation requests on large displays. Rotate the native
    // view so Android maps pointer coordinates and WebView measures landscape.
    static final class LandscapeHost extends FrameLayout {
        LandscapeHost(Context context) { super(context); }
        @Override protected void onMeasure(int wSpec, int hSpec) {
            int w = MeasureSpec.getSize(wSpec), h = MeasureSpec.getSize(hSpec);
            setMeasuredDimension(w, h);
            getChildAt(0).measure(MeasureSpec.makeMeasureSpec(Math.max(w,h), MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(Math.min(w,h), MeasureSpec.EXACTLY));
        }
        @Override protected void onLayout(boolean changed, int l, int t, int r, int b) {
            View view = getChildAt(0);
            int w = r-l, h = b-t;
            view.layout(0,0,Math.max(w,h),Math.min(w,h));
            view.setPivotX(0);
            view.setPivotY(0);
            view.setRotation(h>w ? 90f : 0f);
            view.setTranslationX(h>w ? w : 0);
        }
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (!focus) return;
        var bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        var web = getBridge().getWebView();
        web.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
        web.getSettings().setSupportZoom(false);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        // Prefer the display's native 60 Hz mode for even frame pacing.
        var windowParams = getWindow().getAttributes();
        windowParams.preferredRefreshRate = 60f;
        getWindow().setAttributes(windowParams);
        var parent = (ViewGroup) web.getParent();
        int index = parent.indexOfChild(web);
        var params = web.getLayoutParams();
        parent.removeView(web);
        var host = new LandscapeHost(this);
        host.addView(web, new FrameLayout.LayoutParams(-1, -1));
        parent.addView(host, index, params);
        var root = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            var bars = insets.getInsets(WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(root);
    }
}
`);
