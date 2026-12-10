#!/bin/sh
# Smoke test for one server: the redirect works and nothing else changed.
#   sh scripts/check-routes.sh social.ouest-france.fr before   # before the nginx change
#   sh scripts/check-routes.sh social.ouest-france.fr after    # after it
# Exit code 1 when any route answers differently from what is expected.
set -u

domain="${1:?usage: check-routes.sh <domain> before|after}"
phase="${2:?usage: check-routes.sh <domain> before|after}"
base="https://$domain"
failures=0

# check <label> <expected status> <expected Location substring or -> <path> [Accept header]
check() {
	label="$1"
	want_code="$2"
	want_location="$3"
	path="$4"
	accept="${5:-text/html}"
	result=$(curl -sS -m 20 -o /dev/null -H "Accept: $accept" \
		-w '%{http_code} %{redirect_url}' "$base$path" 2>&1)
	code="${result%% *}"
	location="${result#* }"
	ok=yes
	[ "$code" = "$want_code" ] || ok=no
	if [ "$want_location" != "-" ]; then
		case "$location" in *"$want_location"*) ;; *) ok=no ;; esac
	fi
	if [ "$ok" = yes ]; then
		printf 'ok    %-34s %s %s\n' "$label" "$code" "$location"
	else
		printf 'FAIL  %-34s got %s %s, want %s %s\n' "$label" "$code" "$location" "$want_code" "$want_location"
		failures=$((failures + 1))
	fi
}

echo "== $domain ($phase)"

# The only two routes that change.
if [ "$phase" = after ]; then
	check "home redirects" 302 "/download/" "/"
	check "explore redirects" 302 "/download/" "/explore"
	check "landing page" 200 - "/download/"
else
	check "home (Mastodon)" 200 - "/"
	check "explore (Mastodon)" 200 - "/explore"
fi

# Everything below must answer the same before and after.
check "about" 200 - "/about"
check "privacy policy (app opens it)" 200 - "/privacy-policy"
check "sign in" 200 - "/auth/sign_in"
check "sign up" 200 - "/auth/sign_up"
check "password reset" 200 - "/auth/password/new"
check "admin needs sign in" 302 "/auth/sign_in" "/admin/dashboard"
check "settings need sign in" 302 "/auth/sign_in" "/settings/profile"
check "oauth (app login)" 302 "/auth/sign_in" "/oauth/authorize"
check "web app" 200 - "/home"
check "api instance" 200 - "/api/v2/instance" "application/json"
check "api public timeline" 200 - "/api/v1/timelines/public?limit=1" "application/json"
check "aasa (iOS app links)" 200 - "/.well-known/apple-app-site-association" "application/json"
check "assetlinks (Android app links)" 200 - "/.well-known/assetlinks.json" "application/json"
check "nodeinfo" 200 - "/.well-known/nodeinfo" "application/json"
check "host-meta" 200 - "/.well-known/host-meta" "*/*"

# A real local account, for profile, federation and webfinger checks.
user=$(curl -sS -m 20 "$base/api/v1/directory?limit=1&local=true" |
	grep -oE '"username":"[^"]+"' | head -1 | cut -d'"' -f4)
if [ -n "$user" ]; then
	check "profile page /@$user" 200 - "/@$user"
	check "federation /@$user (ActivityPub)" 200 - "/@$user" "application/activity+json"
	check "webfinger $user" 200 - "/.well-known/webfinger?resource=acct:$user@$domain" "application/json"
else
	echo "skip  profile, federation and webfinger checks: no local account in the directory"
fi

echo "$failures failure(s)"
[ "$failures" -eq 0 ]
