package app.bookorbitpp.android.net;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class AppGlobalsScriptTest {

    @Test
    public void writesTheGlobal() {
        assertEquals(
            "window.__BOOKORBITPP__={\"server\":\"https://books.example.com\",\"instanceId\":\"abc-1\",\"appVersion\":\"1.0\"};",
            AppGlobalsScript.script("https://books.example.com", "abc-1", "1.0")
        );
        assertEquals("window.__BOOKORBITPP__={\"server\":null,\"instanceId\":null,\"appVersion\":\"\"};", AppGlobalsScript.script(null, null, null));
    }

    @Test
    public void quotesSafelyForAScript() {
        assertEquals("\"a\\\"b\\\\c\\n\\u003c/script>\\u2028\\u0001\"", AppGlobalsScript.quote("a\"b\\c\n</script> \u0001"));
    }
}
