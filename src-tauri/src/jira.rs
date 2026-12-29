use std::time::Duration;

use reqwest::{header, redirect, Client, Method, Url};
use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "com.timetray.app";
const KEYRING_USER: &str = "jira";

#[derive(Serialize, Deserialize)]
struct Credentials {
    site: String,
    email: String,
    token: String,
}

/// What the webview may know about the saved account. The token never leaves Rust.
#[derive(Debug, Serialize)]
pub struct JiraAccount {
    site: String,
    email: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JiraResponse {
    status: u16,
    body: String,
    retry_after: Option<u64>,
}

fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
}

fn load() -> Result<Option<Credentials>, String> {
    match entry()?.get_password() {
        Ok(json) => serde_json::from_str(&json)
            .map(Some)
            .map_err(|_| "Saved Jira credentials are unreadable. Reconnect in Settings.".into()),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn normalize_site(input: &str) -> Result<String, String> {
    let host = input
        .trim()
        .trim_start_matches("https://")
        .split('/')
        .next()
        .unwrap_or_default()
        .to_lowercase();
    let name = host.strip_suffix(".atlassian.net").unwrap_or_default();
    let valid = !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if valid {
        Ok(host)
    } else {
        Err("Site must look like your-company.atlassian.net".into())
    }
}

/// The token is attached to every request, so only this Jira site's REST API may be reached.
fn build_url(site: &str, path: &str) -> Result<Url, String> {
    let url = Url::parse(&format!("https://{site}"))
        .and_then(|base| base.join(path))
        .map_err(|e| e.to_string())?;
    let allowed = url.scheme() == "https"
        && url.host_str() == Some(site)
        && url.path().starts_with("/rest/api/3/");
    if allowed {
        Ok(url)
    } else {
        Err("Blocked request outside the Jira API".into())
    }
}

async fn send(
    credentials: &Credentials,
    method: &str,
    path: &str,
    body: Option<String>,
) -> Result<JiraResponse, String> {
    let method = match method {
        "GET" => Method::GET,
        "POST" => Method::POST,
        "PUT" => Method::PUT,
        "DELETE" => Method::DELETE,
        _ => return Err(format!("Unsupported method {method}")),
    };
    let client = Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?;

    let mut request = client
        .request(method, build_url(&credentials.site, path)?)
        .basic_auth(&credentials.email, Some(&credentials.token))
        .header(header::ACCEPT, "application/json");
    if let Some(json) = body {
        request = request
            .header(header::CONTENT_TYPE, "application/json")
            .body(json);
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("Could not reach Jira: {}", e.without_url()))?;
    let status = response.status().as_u16();
    let retry_after = response
        .headers()
        .get(header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok());
    let body = response.text().await.map_err(|e| e.to_string())?;
    Ok(JiraResponse {
        status,
        body,
        retry_after,
    })
}

#[tauri::command]
pub fn jira_account() -> Result<Option<JiraAccount>, String> {
    Ok(load()?.map(|c| JiraAccount {
        site: c.site,
        email: c.email,
    }))
}

/// Saves the credentials only after Jira accepts them.
#[tauri::command]
pub async fn jira_connect(
    site: String,
    email: String,
    token: String,
) -> Result<JiraAccount, String> {
    let credentials = Credentials {
        site: normalize_site(&site)?,
        email: email.trim().to_string(),
        token: token.trim().to_string(),
    };
    let response = send(&credentials, "GET", "/rest/api/3/myself", None).await?;
    match response.status {
        200 => {}
        401 | 403 => return Err("Jira rejected this email and API token".into()),
        status => return Err(format!("Jira answered with status {status}")),
    }
    let json = serde_json::to_string(&credentials).map_err(|e| e.to_string())?;
    entry()?.set_password(&json).map_err(|e| e.to_string())?;
    Ok(JiraAccount {
        site: credentials.site,
        email: credentials.email,
    })
}

#[tauri::command]
pub fn jira_disconnect() -> Result<(), String> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn jira_request(
    method: String,
    path: String,
    body: Option<String>,
) -> Result<JiraResponse, String> {
    let credentials = load()?.ok_or("Jira is not connected. Connect it in Settings.")?;
    send(&credentials, &method, &path, body).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_a_pasted_site_url() {
        assert_eq!(
            normalize_site(" https://Acme.atlassian.net/jira/x ").unwrap(),
            "acme.atlassian.net"
        );
    }

    #[test]
    fn rejects_hosts_outside_atlassian() {
        for site in ["evil.com", "a.atlassian.net.evil.com", "x@evil.com", ".atlassian.net", ""] {
            assert!(normalize_site(site).is_err(), "{site}");
        }
    }

    #[test]
    fn only_reaches_the_jira_api_of_the_saved_site() {
        let site = "acme.atlassian.net";
        assert!(build_url(site, "/rest/api/3/myself").is_ok());
        for path in [
            "https://evil.com/rest/api/3/x",
            "//evil.com/rest/api/3/x",
            "/rest/api/3/../../../wiki",
            "/wiki/rest",
        ] {
            assert!(build_url(site, path).is_err(), "{path}");
        }
    }
}
