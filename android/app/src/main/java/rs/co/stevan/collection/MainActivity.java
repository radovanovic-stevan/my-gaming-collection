package rs.co.stevan.collection;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/**
 * The whole app: one WebView showing the collection site. It stays on that site;
 * links to anywhere else are blocked rather than handed to a browser.
 */
public class MainActivity extends Activity {

    private static final String HOME = "https://collection.stevan.co.rs/";
    private static final String HOST = "collection.stevan.co.rs";

    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportMultipleWindows(false); // target="_blank" opens in place

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equalsIgnoreCase(uri.getHost())) return false;
                Toast.makeText(MainActivity.this, "Only the collection opens here", Toast.LENGTH_SHORT).show();
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                view.loadDataWithBaseURL(HOME, OFFLINE_PAGE, "text/html", "utf-8", null);
            }
        });

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(HOME);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        web.saveState(outState);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private static final String OFFLINE_PAGE =
        "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
        + "<style>body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;"
        + "justify-content:center;gap:16px;font-family:sans-serif;background:#f4f3f0;color:#333}"
        + "a{background:#5b4cf0;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none}"
        + "@media (prefers-color-scheme:dark){body{background:#111114;color:#ecebe8}a{background:#8f84ff;color:#111114}}</style>"
        + "</head><body><div style='font-size:48px'>🎮</div><div>Can't reach the collection.</div>"
        + "<a href='" + HOME + "'>Try again</a></body></html>";
}
