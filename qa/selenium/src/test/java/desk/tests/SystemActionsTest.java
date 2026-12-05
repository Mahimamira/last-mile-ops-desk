package desk.tests;

import desk.base.BaseTest;
import desk.pages.SiteHeader;
import org.testng.annotations.Test;

import static org.testng.Assert.assertFalse;
import static org.testng.Assert.assertTrue;

/** Header buttons on every page: "Run SLA watch" and "Reset demo" (with Cancel / Reset confirm dialog). */
public class SystemActionsTest extends BaseTest {

    @Test(description = "Run SLA watch shows a success toast with the counts")
    public void runSlaWatchShowsToast() {
        driver.get(url("/queue"));
        String toast = new SiteHeader(driver).runSlaWatch();

        assertTrue(toast.contains("SLA watch ran"), toast);
        assertTrue(toast.matches("(?s).*\\d+ new, \\d+ upgraded to breach, \\d+ closed.*"), toast);
    }

    @Test(description = "Reset demo asks first: Cancel changes nothing, Reset regenerates the data")
    public void resetDemoDialogCancelThenConfirm() {
        driver.get(url("/"));
        SiteHeader header = new SiteHeader(driver);

        header.openResetDialog();
        assertTrue(header.dialogText().contains("Reset the demo data?"), header.dialogText());
        stepScreenshot("dialog_open");
        header.cancelReset();
        assertFalse(header.isDialogOpen(), "Cancel closes the dialog");

        header.openResetDialog();
        String toast = header.confirmReset();
        assertTrue(toast.contains("Fresh orders and tickets generated"), toast);
    }
}
