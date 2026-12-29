package app.bookorbitpp.android.update;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.Set;
import org.junit.Test;

public class UpdateRulesTest {

    private static final String APP = "app.bookorbitpp.android";
    private static final Set<String> KEY = Set.of("key");
    private static final PackageFacts INSTALLED = new PackageFacts(APP, 3140001, "3.14.0-custom.1", 26, KEY);

    @Test
    public void acceptsANewerPackageOfThisAppWithTheSameKey() {
        assertNull(check(new PackageFacts(APP, 3140002, "3.14.0-custom.2", 26, KEY)));
    }

    @Test
    public void refusesADowngradeAndTheSameVersion() {
        PackageFacts older = new PackageFacts(APP, 3130002, "3.13.0-custom.2", 26, KEY);
        assertEquals(UpdateFailure.NOT_NEWER, UpdateRules.check(INSTALLED, older, 3130002, 35));
        assertEquals(UpdateFailure.NOT_NEWER, UpdateRules.check(INSTALLED, INSTALLED, 3140001, 35));
    }

    @Test
    public void refusesAnotherApp() {
        assertEquals(UpdateFailure.OTHER_APP, check(new PackageFacts("app.example.other", 3140002, "3.14.0", 26, KEY)));
    }

    @Test
    public void refusesAnotherKeyAnExtraKeyOrNone() {
        assertEquals(UpdateFailure.OTHER_KEY, check(new PackageFacts(APP, 3140002, "3.14.0", 26, Set.of("other"))));
        assertEquals(UpdateFailure.OTHER_KEY, check(new PackageFacts(APP, 3140002, "3.14.0", 26, Set.of("key", "other"))));
        assertEquals(UpdateFailure.OTHER_KEY, check(new PackageFacts(APP, 3140002, "3.14.0", 26, Set.of())));
    }

    @Test
    public void refusesAPackageThatIsNotWhatTheServerDescribed() {
        assertEquals(UpdateFailure.CORRUPT, check(new PackageFacts(APP, 3140009, "3.14.0-custom.9", 26, KEY)));
        assertEquals(UpdateFailure.CORRUPT, check(null));
    }

    @Test
    public void refusesAPackageThisAndroidCannotRun() {
        assertEquals(UpdateFailure.ANDROID_TOO_OLD, check(new PackageFacts(APP, 3140002, "3.14.0", 36, KEY)));
    }

    private static UpdateFailure check(PackageFacts candidate) {
        return UpdateRules.check(INSTALLED, candidate, 3140002, 35);
    }
}
