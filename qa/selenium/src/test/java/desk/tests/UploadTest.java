package desk.tests;

import desk.base.BaseTest;
import desk.pages.UploadPage;
import org.testng.annotations.Test;

import java.util.List;
import java.util.stream.IntStream;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertFalse;
import static org.testng.Assert.assertTrue;

/** Seller file upload: today's sample has 52 rows, 40 good and 12 broken (one for each rule R01-R12). */
public class UploadTest extends BaseTest {

    private static final List<String> ALL_RULES =
            IntStream.rangeClosed(1, 12).mapToObj(i -> String.format("R%02d", i)).toList();

    @Test(description = "Checking today's sample shows 52 rows, 40 accepted, 12 held and every rule R01-R12")
    public void checkSampleFileShowsRuleReport() {
        UploadPage upload = new UploadPage(driver).open();
        int batchesBefore = upload.batchIds().size();

        String fileLabel = upload.useTodaysSample();
        assertTrue(fileLabel.contains(".csv"), "File label: " + fileLabel);
        upload.checkFile();

        assertEquals(upload.reportNumber("rep-total"), 52, "Rows in file");
        assertEquals(upload.reportNumber("rep-valid"), 40, "Accepted");
        assertEquals(upload.reportNumber("rep-invalid"), 12, "Held back");
        assertTrue(upload.reportNumber("rep-fixed") > 0, "Some values should be fixed automatically");
        assertEquals(upload.heldRuleCodes(), ALL_RULES, "Every rule should appear once in 'Why rows were held'");
        assertEquals(upload.rowsTable().rowCount(), 52, "Row-by-row table");
        assertTrue(upload.saveButtonText().contains("accept 40 orders, raise 12 tickets"), upload.saveButtonText());

        // "Check" is a dry run: nothing was saved yet.
        assertEquals(upload.batchIds().size(), batchesBefore, "Checking must not create a batch");
    }

    @Test(description = "Saving the checked file shows a success alert and adds the batch to the list")
    public void saveSampleFileCreatesBatch() {
        UploadPage upload = new UploadPage(driver).open();
        List<String> before = upload.batchIds();
        upload.useTodaysSample();
        upload.checkFile();

        String alert = upload.save();

        String batchId = alert.split(" ")[0];
        assertTrue(batchId.startsWith("BATCH-"), "Alert: " + alert);
        assertTrue(alert.contains("40 orders were added"), "Alert: " + alert);
        assertTrue(alert.contains("12 rows were held and became tickets"), "Alert: " + alert);
        upload.waitForToast(batchId + " saved");

        assertFalse(before.contains(batchId), "Batch id should be new");
        new org.openqa.selenium.support.ui.WebDriverWait(driver, java.time.Duration.ofSeconds(10))
                .until(d -> upload.batchIds().contains(batchId));
        assertEquals(upload.batchIds().size(), before.size() + 1, "One new row in 'Files uploaded so far'");
    }
}
