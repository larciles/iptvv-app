package com.lisandro.iptvv;

import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Intercepta el boton Back del remote del Fire TV.
     *
     * El default es cerrar la app, lo que arruina la experiencia cuando el
     * usuario solo queria salir del fullscreen. Le preguntamos al JS si quiere
     * manejarlo (via window.__onBackPressed). Si retorna true, ya esta. Si
     * retorna false (o no existe), cerramos la app como default.
     */
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().evaluateJavascript(
                    "(function(){try{return window.__onBackPressed?window.__onBackPressed():false;}catch(e){return false;}})()",
                    value -> {
                        if (!"true".equals(value)) {
                            runOnUiThread(() -> finish());
                        }
                    }
                );
                return true; // consumimos siempre, el JS decide
            }
        }
        return super.onKeyDown(keyCode, event);
    }
}
