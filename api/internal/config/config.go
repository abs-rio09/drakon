// Package config reads the server settings from environment variables.
// Secrets (the database password) are never written in code: they come from
// the environment, or from the gitignored .env file during local development.
package config

import (
	"bufio"
	"errors"
	"fmt"
	"github.com/abs-rio09/drakon/api/internal/totp"
	"net/url"
	"os"
	"regexp"
	"strings"
)

// DevOrigin is the Vite dev server: the only allowed origin when
// ALLOWED_ORIGINS is not set.
const DevOrigin = "http://localhost:5173"

type Config struct {
	DatabaseURL string // postgres://user:password@host:5432/db?sslmode=disable
	Port        string // 8080 if not set
	// CookieSecure puts "Secure" on the admin cookie (sent over HTTPS only).
	// Keep it true. Browsers make an exception for http://localhost, so it
	// works in dev too. COOKIE_SECURE=false only for testing from another
	// device on plain http (e.g. your phone on http://192.168.x.x:5173).
	CookieSecure bool
	// AllowedOrigins: the websites allowed to send admin changes (CSRF
	// guard). ALLOWED_ORIGINS="https://a.example,https://b.example".
	AllowedOrigins []string
	// TrustedProxy says which proxy in front of the API may tell us the
	// visitor's IP address (for the per-IP rate limits). "" = nobody: the
	// direct connection address is used, and forwarded-IP headers are
	// ignored, because any visitor can type them. "cloudflare" = our Worker
	// (web/worker/index.ts), proven by ProxySecret on every request.
	TrustedProxy string
	// ProxySecret is shared by the Worker and the API (TRUSTED_PROXY=cloudflare
	// only). A request that does not carry it is treated like a direct one.
	ProxySecret string
	// AnalyticsAccountID and AnalyticsToken let the sweep read the visit
	// counts from Cloudflare Analytics Engine (internal/visits). Both empty =
	// off. The token needs only "Account Analytics: Read".
	AnalyticsAccountID string
	AnalyticsToken     string
	// The Monday digest email (internal/digest), sent through Resend to the
	// owner only. RESEND_API_KEY and DIGEST_EMAIL: both or neither (= off).
	// DIGEST_FROM is optional: Resend's test sender until DRAKON has a domain
	// (the test sender delivers only to the email of the Resend account).
	ResendKey   string
	DigestEmail string
	DigestFrom  string
	// TOTPKey encrypts the authenticator-app secret (admin 2-step login,
	// internal/totp). TOTP_KEY = 64 hex characters (openssl rand -hex 32).
	// Empty = 2-step login cannot be turned on.
	TOTPKey []byte
	// The AI Advisor (internal/agent). AI_API_TOKEN empty = the Advisor is
	// off. AI_API_URL is any OpenAI-compatible Chat Completions URL; empty =
	// Cloudflare Workers AI of AI_ACCOUNT_ID (or ANALYTICS_ACCOUNT_ID, the
	// same Cloudflare account). The token needs "Workers AI: Read".
	AIURL   string
	AIToken string
	// "Sign in with Google" for customers (internal/customers). All three or
	// none (= the sign-in button is hidden). GOOGLE_CLIENT_SECRET is a
	// secret: Render only, never in git. GOOGLE_REDIRECT_URL must be exactly
	// the "Authorized redirect URI" in Google Cloud:
	// https://<site>/api/auth/google/callback
	GoogleClientID     string
	GoogleClientSecret string
	GoogleRedirectURL  string
}

// workersAIURL is Cloudflare's OpenAI-compatible endpoint for one account.
func workersAIURL(accountID string) string {
	return "https://api.cloudflare.com/client/v4/accounts/" + accountID + "/ai/v1/chat/completions"
}

// DefaultDigestFrom is Resend's shared test sender.
const DefaultDigestFrom = "DRAKON <onboarding@resend.dev>"

// emailPattern: one plain address, enough to catch a typo in a setting.
var emailPattern = regexp.MustCompile(`^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$`)

// accountIDPattern: a Cloudflare account id is 32 hex characters.
var accountIDPattern = regexp.MustCompile(`^[0-9a-f]{32}$`)

// TrustedProxyCloudflare is the only proxy we know today.
const TrustedProxyCloudflare = "cloudflare"

// minProxySecret is the shortest PROXY_SECRET we accept (openssl rand -hex 32
// gives 64 characters).
const minProxySecret = 32

// Load reads the config. Call LoadDotEnv first in local development.
func Load() (Config, error) {
	cfg := Config{
		DatabaseURL:  os.Getenv("DATABASE_URL"),
		Port:         os.Getenv("PORT"),
		CookieSecure: true,
	}
	if cfg.Port == "" {
		cfg.Port = "8080"
	}
	if cfg.DatabaseURL == "" {
		return cfg, errors.New("DATABASE_URL is not set (add it to .env, see .env.example)")
	}
	switch strings.ToLower(strings.TrimSpace(os.Getenv("COOKIE_SECURE"))) {
	case "", "true", "1", "yes":
	case "false", "0", "no":
		cfg.CookieSecure = false
	default:
		return cfg, errors.New("COOKIE_SECURE must be true or false")
	}
	cfg.AnalyticsAccountID = strings.TrimSpace(os.Getenv("ANALYTICS_ACCOUNT_ID"))
	cfg.AnalyticsToken = strings.TrimSpace(os.Getenv("ANALYTICS_API_TOKEN"))
	if (cfg.AnalyticsAccountID == "") != (cfg.AnalyticsToken == "") {
		return cfg, errors.New("set both ANALYTICS_ACCOUNT_ID and ANALYTICS_API_TOKEN, or neither")
	}
	if cfg.AnalyticsAccountID != "" && !accountIDPattern.MatchString(cfg.AnalyticsAccountID) {
		return cfg, errors.New("ANALYTICS_ACCOUNT_ID must be the 32-character Cloudflare account id")
	}
	cfg.ResendKey = strings.TrimSpace(os.Getenv("RESEND_API_KEY"))
	cfg.DigestEmail = strings.TrimSpace(os.Getenv("DIGEST_EMAIL"))
	cfg.DigestFrom = strings.TrimSpace(os.Getenv("DIGEST_FROM"))
	if (cfg.ResendKey == "") != (cfg.DigestEmail == "") {
		return cfg, errors.New("set both RESEND_API_KEY and DIGEST_EMAIL, or neither")
	}
	if cfg.DigestEmail != "" && !emailPattern.MatchString(cfg.DigestEmail) {
		return cfg, errors.New("DIGEST_EMAIL must be one email address")
	}
	if cfg.DigestFrom == "" {
		cfg.DigestFrom = DefaultDigestFrom
	}
	totpKey, err := totp.ParseKey(strings.TrimSpace(os.Getenv("TOTP_KEY")))
	if err != nil {
		return cfg, err
	}
	cfg.TOTPKey = totpKey
	cfg.AIToken = strings.TrimSpace(os.Getenv("AI_API_TOKEN"))
	cfg.AIURL = strings.TrimSpace(os.Getenv("AI_API_URL"))
	if cfg.AIToken != "" && cfg.AIURL == "" {
		account := strings.TrimSpace(os.Getenv("AI_ACCOUNT_ID"))
		if account == "" {
			account = cfg.AnalyticsAccountID
		}
		if !accountIDPattern.MatchString(account) {
			return cfg, errors.New("AI_API_TOKEN needs AI_ACCOUNT_ID (the 32-character Cloudflare account id) or AI_API_URL")
		}
		cfg.AIURL = workersAIURL(account)
	}
	if cfg.AIURL != "" && !strings.HasPrefix(cfg.AIURL, "https://") {
		return cfg, errors.New("AI_API_URL must start with https://")
	}
	cfg.GoogleClientID = strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID"))
	cfg.GoogleClientSecret = strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_SECRET"))
	cfg.GoogleRedirectURL = strings.TrimSpace(os.Getenv("GOOGLE_REDIRECT_URL"))
	if err := checkGoogle(cfg); err != nil {
		return cfg, err
	}
	origins, err := ParseOrigins(os.Getenv("ALLOWED_ORIGINS"))
	if err != nil {
		return cfg, err
	}
	cfg.AllowedOrigins = origins
	switch proxy := strings.ToLower(strings.TrimSpace(os.Getenv("TRUSTED_PROXY"))); proxy {
	case "":
	case TrustedProxyCloudflare:
		cfg.TrustedProxy = proxy
		cfg.ProxySecret = strings.TrimSpace(os.Getenv("PROXY_SECRET"))
		if len(cfg.ProxySecret) < minProxySecret {
			return cfg, fmt.Errorf("TRUSTED_PROXY=cloudflare needs PROXY_SECRET (at least %d characters, the same as the Worker's secret)", minProxySecret)
		}
	default:
		return cfg, errors.New(`TRUSTED_PROXY must be empty or "cloudflare"`)
	}
	return cfg, nil
}

// ParseOrigins reads a comma-separated list like
// "https://drakon.example.workers.dev,http://localhost:5173".
// Each origin is scheme://host[:port], without a path or a trailing slash,
// exactly as browsers send it in the Origin header. Empty = DevOrigin.
func ParseOrigins(raw string) ([]string, error) {
	out := []string{}
	for _, part := range strings.Split(raw, ",") {
		o := strings.TrimSpace(part)
		if o == "" {
			continue
		}
		u, err := url.Parse(o)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" ||
			u.Path != "" || u.RawQuery != "" || u.User != nil {
			return nil, fmt.Errorf("ALLOWED_ORIGINS: %q is not an origin like https://example.com (no path, no trailing slash)", o)
		}
		out = append(out, o)
	}
	if len(out) == 0 {
		out = []string{DevOrigin}
	}
	return out, nil
}

// LoadDotEnv reads KEY=value lines from the first file in paths that exists
// and puts them into the environment. Real environment variables win: a key
// that is already set is left alone. Lines starting with # are comments.
// It returns the file it read, or "" when none was found.
func LoadDotEnv(paths ...string) (string, error) {
	for _, path := range paths {
		f, err := os.Open(path)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		defer f.Close()

		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			key, value, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			key = strings.TrimSpace(strings.TrimPrefix(key, "export "))
			value = strings.Trim(strings.TrimSpace(value), `"'`)
			if _, set := os.LookupEnv(key); !set {
				os.Setenv(key, value)
			}
		}
		return path, scanner.Err()
	}
	return "", nil
}

// checkGoogle: all three Google settings or none, and a redirect URL that
// ends at our callback route (https, or http only for localhost in dev).
func checkGoogle(cfg Config) error {
	set := 0
	for _, v := range []string{cfg.GoogleClientID, cfg.GoogleClientSecret, cfg.GoogleRedirectURL} {
		if v != "" {
			set++
		}
	}
	if set == 0 {
		return nil
	}
	if set != 3 {
		return errors.New("set all of GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URL, or none")
	}
	u, err := url.Parse(cfg.GoogleRedirectURL)
	if err != nil || u.Path != "/api/auth/google/callback" || u.RawQuery != "" ||
		!(u.Scheme == "https" || (u.Scheme == "http" && u.Hostname() == "localhost")) {
		return errors.New("GOOGLE_REDIRECT_URL must be https://<your site>/api/auth/google/callback")
	}
	return nil
}
