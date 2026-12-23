"""Smoke test the production build using Safari on an ephemeral macOS runner."""
import functools
import http.server
import threading
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with webdriver.Safari() as browser:
            print("Safari", browser.capabilities.get("browserVersion"), flush=True)
            wait = WebDriverWait(browser, 45)
            def find(selector):
                return wait.until(lambda b: b.find_element(By.CSS_SELECTOR, selector))

            def click(selector):
                target = find(selector)
                browser.execute_script("arguments[0].scrollIntoView({block:'center'})", target)
                target.click()

            base = f"http://127.0.0.1:{server.server_port}/"
            browser.get(base)
            find("#animal")
            click("#pick-world")
            browser.switch_to.active_element.send_keys(Keys.ESCAPE)
            click("#expedition")
            click("#runExperiment")
            wait.until(lambda b: "20000" in find("#tick").text)
            click("#envReport")
            find("[data-kin]")
            counts = [n.text for n in browser.find_elements(By.CSS_SELECTOR, ".envPair strong")]
            assert counts == ["0 次", "166 次"], counts
            browser.switch_to.active_element.send_keys(Keys.ESCAPE)
            click("#neuroDemo")
            click("#bStart")
            assert "#6" in find(".bcompare").text
            assert len(browser.find_elements(By.CSS_SELECTOR, ".brain line")) == 60
            click("#bNext")
            wait.until(lambda b: "沿用" in find(".bstat").text)
            click("#bTree")
            find(".kin-card")
            browser.switch_to.active_element.send_keys(Keys.ESCAPE)
            click("#studio")
            click("#srun")
            wait.until(lambda b: "批次結束" in find("#sstatus").text)
            print("Batch study passed")
            print("Seasonal replay, neural inspection and family navigation passed")
    finally:
        server.shutdown()
