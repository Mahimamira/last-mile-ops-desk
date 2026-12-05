package desk.base;

import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.testng.ITestResult;
import org.testng.annotations.AfterMethod;
import org.testng.annotations.BeforeMethod;
import org.testng.annotations.BeforeSuite;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Duration;

/**
 * Parent of every test class.
 *
 * <ul>
 *   <li>Once per suite: resets the demo data through the API so every run starts from the same state.</li>
 *   <li>Before each test: starts a fresh headless Chrome (1440x900). A fresh browser means fresh cookies,
 *       so every test starts as the default role (the agent) and tests do not depend on each other.</li>
 *   <li>After each test: saves a screenshot to {@code screenshots/<TestClass>_<testName>.png} as proof,
 *       with a {@code _FAILED} suffix when the test failed, then closes the browser.</li>
 * </ul>
 */
public abstract class BaseTest {

    /** App under test. Override with {@code -DbaseUrl=...}. */
    public static final String BASE_URL = System.getProperty("baseUrl", "http://localhost:3222").replaceAll("/$", "");

    /** Screenshots go next to pom.xml, in qa/selenium/screenshots. */
    protected static final Path SCREENSHOT_DIR = Paths.get(System.getProperty("user.dir"), "screenshots");

    /**
     * Plain HTTP/1.1 client for API calls (reset, CSV checks). Java's default would first try an HTTP/2
     * upgrade, which the Next.js server answers by closing the connection.
     */
    protected static final HttpClient HTTP = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    protected WebDriver driver;
    private String testName;

    @BeforeSuite(alwaysRun = true)
    public void resetDemoData() throws IOException, InterruptedException {
        HttpResponse<String> response = HTTP.send(
                HttpRequest.newBuilder(URI.create(BASE_URL + "/api/system/reset"))
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .timeout(Duration.ofSeconds(60))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IllegalStateException("Could not reset demo data at " + BASE_URL + ": HTTP " + response.statusCode());
        }
        // Start every run with an empty screenshots folder, so it only holds proof of the latest run.
        Files.createDirectories(SCREENSHOT_DIR);
        try (var old = Files.newDirectoryStream(SCREENSHOT_DIR, "*.png")) {
            for (Path png : old) Files.delete(png);
        }
    }

    @BeforeMethod(alwaysRun = true)
    public void startBrowser(java.lang.reflect.Method method, Object[] parameters) {
        testName = getClass().getSimpleName() + "_" + method.getName()
                + (parameters.length > 0 ? "_" + parameters[0] : "");

        ChromeOptions options = new ChromeOptions();
        options.addArguments("--headless=new", "--window-size=1440,900", "--disable-gpu", "--no-first-run",
                "--no-default-browser-check", "--lang=en-IN");
        // Selenium Manager (built into Selenium 4) finds or downloads the matching chromedriver.
        driver = new ChromeDriver(options);
        driver.manage().timeouts().pageLoadTimeout(Duration.ofSeconds(45));
    }

    @AfterMethod(alwaysRun = true)
    public void closeBrowser(ITestResult result) {
        if (driver == null) return;
        try {
            String suffix = result.getStatus() == ITestResult.FAILURE ? "_FAILED" : "";
            saveScreenshot(testName + suffix);
        } finally {
            driver.quit();
            driver = null;
        }
    }

    /** Saves a PNG of the current browser window. Tests also call this for mid-flow proof shots. */
    protected Path saveScreenshot(String name) {
        try {
            Path target = SCREENSHOT_DIR.resolve(name.replaceAll("[^A-Za-z0-9._-]", "_") + ".png");
            Path png = ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE).toPath();
            Files.copy(png, target, StandardCopyOption.REPLACE_EXISTING);
            return target;
        } catch (Exception e) {
            System.err.println("Screenshot failed for " + name + ": " + e.getMessage());
            return null;
        }
    }

    /** Step screenshots are prefixed with the test name so they sort next to the final one. */
    protected void stepScreenshot(String step) {
        saveScreenshot(testName + "__" + step);
    }

    protected String url(String path) {
        return BASE_URL + path;
    }
}
