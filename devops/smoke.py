import time, json
from urllib.request import urlopen
import pytest
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

def browser():
    opts = webdriver.ChromeOptions()
    for flag in ['--headless','--no-sandbox','--disable-dev-shm-usage','--window-size=1550,1500','--no-proxy-server']:
        opts.add_argument(flag)
    return webdriver.Chrome(service=Service('/usr/bin/chromedriver'), options=opts)

def test_login_and_recovery():
    d=browser()
    try:
        wait=WebDriverWait(d,20)
        d.get('http://frontend/login')
        wait.until(lambda x:x.find_element(By.CSS_SELECTOR,'input[type=email]')).send_keys('demo@example.org')
        d.save_screenshot('/reports/login.png')
        d.find_element(By.CSS_SELECTOR,'a[href="/forgot-password"]').click()
        wait.until(lambda x:x.current_url.endswith('/forgot-password') and x.find_element(By.CSS_SELECTOR,'input[type=email]'))
        d.save_screenshot('/reports/recovery.png')
        d.get('http://frontend/login')
        wait.until(lambda x:x.find_element(By.CSS_SELECTOR,'a[href="/register"]')).click()
        wait.until(lambda x:x.current_url.endswith('/register') and x.find_element(By.CSS_SELECTOR,'input[type=email]'))
        d.save_screenshot('/reports/register.png')
    except Exception:
        d.save_screenshot('/reports/selenium-failure.png')
        raise
    finally:
        d.quit()

@pytest.mark.parametrize('url',['http://frontend/api/health','http://ai-service:8000/health'])
def test_interactions(url):
    for attempt in range(45):
        try:
            with urlopen(url,timeout=4) as response:
                assert json.load(response)['status']=='ok'
            return
        except Exception:
            if attempt==44: raise
            time.sleep(2)
