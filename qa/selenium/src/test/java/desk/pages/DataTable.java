package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.util.ArrayList;
import java.util.List;

/**
 * Component object for the one table the app uses everywhere (search box, "N rows" counter, pagination).
 * Created with the table's data-testid, e.g. {@code new DataTable(driver, "queue-table")}.
 *
 * <p>Rows are always looked up again instead of being cached: the table re-renders when a filter changes,
 * and old row elements would then be "stale".</p>
 */
public class DataTable extends BasePage {

    private final String rootId;

    public DataTable(WebDriver driver, String rootId) {
        super(driver);
        this.rootId = rootId;
    }

    private By inRoot(String css) {
        return By.cssSelector("[data-testid='" + rootId + "'] " + css);
    }

    public DataTable waitUntilShown() {
        visible(testId(rootId));
        return this;
    }

    /** Number from the "N rows" label: all rows that pass the search/filters, across every page. */
    public int rowCount() {
        return firstNumber(text(inRoot("[data-testid='row-count']")));
    }

    public void search(String query) {
        type(inRoot("[data-testid='table-search']"), query);
    }

    /** Waits until the "N rows" label shows {@code expected}. */
    public void waitForRowCount(int expected) {
        wait.until(d -> {
            try {
                return rowCount() == expected;
            } catch (RuntimeException e) {
                return false;
            }
        });
    }

    /** Waits until the "N rows" label changes away from {@code before}; returns the new count. */
    public int waitForRowCountToChange(int before) {
        wait.until(d -> {
            try {
                return rowCount() != before;
            } catch (RuntimeException e) {
                return false;
            }
        });
        return rowCount();
    }

    /** Data rows on the current page (the "Nothing here" placeholder row is not counted). */
    public List<WebElement> visibleRows() {
        List<WebElement> rows = all(inRoot("tbody tr"));
        if (rows.size() == 1 && rows.get(0).findElements(By.tagName("td")).size() == 1) {
            return List.of();
        }
        return rows;
    }

    public boolean showsEmptyMessage() {
        List<WebElement> rows = all(inRoot("tbody tr"));
        return rows.size() == 1 && rows.get(0).findElements(By.tagName("td")).size() == 1;
    }

    /** Text of every cell of one row. */
    public static List<String> cells(WebElement row) {
        List<String> texts = new ArrayList<>();
        for (WebElement td : row.findElements(By.tagName("td"))) {
            texts.add(td.getText().trim());
        }
        return texts;
    }

    /** Text of one column for all rows on the current page. */
    public List<String> column(int index) {
        List<String> values = new ArrayList<>();
        for (WebElement row : visibleRows()) {
            values.add(row.findElements(By.tagName("td")).get(index).getText().trim());
        }
        return values;
    }

    /** Reads every row on every page (clicks "next page" until the last page). */
    public List<List<String>> allRows() {
        List<List<String>> result = new ArrayList<>();
        while (true) {
            List<WebElement> rows = visibleRows();
            for (WebElement row : rows) result.add(cells(row));
            By next = inRoot("[data-testid='next-page']");
            if (rows.isEmpty() || !isPresent(next) || !driver.findElement(next).isEnabled()) break;
            WebElement firstRow = rows.get(0);
            click(next);
            wait.until(ExpectedConditions.stalenessOf(firstRow));
        }
        return result;
    }
}
