package desk.pages;

import desk.base.BaseTest;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;
import java.util.List;

/**
 * Shared helpers for every page object: locating by data-testid, explicit waits, hydration-safe clicks and toasts.
 *
 * <p>No implicit waits are used anywhere. Every wait is explicit ({@link WebDriverWait}) and waits for a
 * concrete condition, so the tests are fast when the app is fast and patient when it is slow.</p>
 */
public abstract class BasePage {

    protected static final Duration DEFAULT_WAIT = Duration.ofSeconds(15);

    /** Sonner renders each toast as an element with this attribute. */
    private static final By TOAST = By.cssSelector("[data-sonner-toast]");

    protected final WebDriver driver;
    protected final WebDriverWait wait;

    protected BasePage(WebDriver driver) {
        this.driver = driver;
        this.wait = new WebDriverWait(driver, DEFAULT_WAIT);
    }

    /** The one locator strategy of this suite: {@code [data-testid='...']}. */
    public static By testId(String id) {
        return By.cssSelector("[data-testid='" + id + "']");
    }

    protected void open(String path) {
        driver.get(BaseTest.BASE_URL + path);
    }

    protected WebElement visible(By locator) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(locator));
    }

    protected List<WebElement> all(By locator) {
        return driver.findElements(locator);
    }

    protected boolean isPresent(By locator) {
        return !driver.findElements(locator).isEmpty();
    }

    protected String text(By locator) {
        return visible(locator).getText().trim();
    }

    /**
     * Click that is safe right after a navigation. Next.js first sends server-rendered HTML and React then
     * "hydrates" it (attaches the click handlers). A click before hydration does nothing, so we wait until
     * React has attached its props to the element and it is clickable.
     */
    protected void click(By locator) {
        waitForHydration(locator);
        WebElement element = wait.until(ExpectedConditions.elementToBeClickable(locator));
        // Centre it first: the page header is sticky and would cover an element scrolled to the very top.
        ((JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", element);
        element.click();
    }

    protected void waitForHydration(By locator) {
        wait.until(d -> {
            List<WebElement> found = d.findElements(locator);
            if (found.isEmpty()) return false;
            Object hydrated = ((JavascriptExecutor) d).executeScript(
                    "return Object.keys(arguments[0]).some(k => k.startsWith('__reactProps'))", found.get(0));
            return Boolean.TRUE.equals(hydrated);
        });
    }

    protected void type(By locator, String value) {
        waitForHydration(locator);
        WebElement field = visible(locator);
        field.clear();
        field.sendKeys(value);
    }

    protected void pressEscape() {
        driver.switchTo().activeElement().sendKeys(Keys.ESCAPE);
    }

    /** Picks an option from an open Radix Select / dropdown. Options render in a portal at document level. */
    protected String chooseOption(By trigger, String optionText) {
        click(trigger);
        By option = By.xpath("//*[@role='option'][normalize-space()=" + xpathLiteral(optionText) + "]");
        wait.until(ExpectedConditions.elementToBeClickable(option)).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[role='listbox']")));
        return optionText;
    }

    /** Picks the option at {@code index} (0 = first) and returns its label. */
    protected String chooseOption(By trigger, int index) {
        click(trigger);
        List<WebElement> options = wait.until(ExpectedConditions.numberOfElementsToBeMoreThan(By.cssSelector("[role='option']"), index));
        WebElement option = options.get(index);
        String label = option.getText().trim();
        option.click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[role='listbox']")));
        return label;
    }

    /**
     * Waits until a toast whose text contains {@code expected} is shown and returns its full text.
     * Toasts stack and disappear after a few seconds, so we look at all of them on every poll.
     */
    public String waitForToast(String expected) {
        return new WebDriverWait(driver, Duration.ofSeconds(20)).until(d -> {
            for (WebElement toast : d.findElements(TOAST)) {
                try {
                    String t = toast.getText();
                    if (t.contains(expected)) return t;
                } catch (org.openqa.selenium.StaleElementReferenceException ignored) {
                    // the toast closed while we were reading it; check the others
                }
            }
            return null;
        });
    }

    public String currentPath() {
        return driver.getCurrentUrl().replace(BaseTest.BASE_URL, "");
    }

    /** Builds a safe XPath string literal even if the text contains quotes. */
    protected static String xpathLiteral(String s) {
        if (!s.contains("'")) return "'" + s + "'";
        if (!s.contains("\"")) return "\"" + s + "\"";
        return "concat('" + s.replace("'", "', \"'\", '") + "')";
    }

    /** "₹45,579" -> 45579, "–" -> 0. */
    public static long rupees(String text) {
        String digits = text.replaceAll("\\.\\d+$", "").replaceAll("[^0-9-]", "");
        return digits.isEmpty() || digits.equals("-") ? 0 : Long.parseLong(digits);
    }

    /** First number in a label like "Open 27" or "1,204 rows". */
    public static int firstNumber(String text) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d[\\d,]*)").matcher(text);
        if (!m.find()) throw new IllegalArgumentException("No number in: " + text);
        return Integer.parseInt(m.group(1).replace(",", ""));
    }
}
