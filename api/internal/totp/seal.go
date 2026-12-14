package totp

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strconv"
)

// The secret is stored encrypted (AES-256-GCM). The key is TOTP_KEY on
// Render, never in the database: someone who copies the database (a backup,
// a leaked Neon login) still cannot make login codes.

// KeyBytes: TOTP_KEY is 32 random bytes as 64 hex characters
// (openssl rand -hex 32).
const KeyBytes = 32

var (
	ErrNoKey  = errors.New("TOTP_KEY is not set")
	ErrBadKey = errors.New("TOTP_KEY must be 64 hex characters (openssl rand -hex 32)")
	ErrOpen   = errors.New("the 2-step secret cannot be read with this TOTP_KEY")
)

// ParseKey reads TOTP_KEY. "" gives (nil, nil): the feature is off.
func ParseKey(text string) ([]byte, error) {
	if text == "" {
		return nil, nil
	}
	key, err := hex.DecodeString(text)
	if err != nil || len(key) != KeyBytes {
		return nil, ErrBadKey
	}
	return key, nil
}

func gcm(key []byte) (cipher.AEAD, error) {
	if len(key) != KeyBytes {
		return nil, ErrNoKey
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// aad ties a sealed secret to its admin: a row copied onto another admin
// does not open.
func aad(adminID int64) []byte { return []byte("drakon-totp:" + strconv.FormatInt(adminID, 10)) }

// Seal encrypts a secret: nonce + ciphertext.
func Seal(key, secret []byte, adminID int64) ([]byte, error) {
	g, err := gcm(key)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, g.NonceSize())
	rand.Read(nonce)
	return g.Seal(nonce, nonce, secret, aad(adminID)), nil
}

// Open decrypts what Seal made.
func Open(key, sealed []byte, adminID int64) ([]byte, error) {
	g, err := gcm(key)
	if err != nil {
		return nil, err
	}
	if len(sealed) < g.NonceSize() {
		return nil, ErrOpen
	}
	out, err := g.Open(nil, sealed[:g.NonceSize()], sealed[g.NonceSize():], aad(adminID))
	if err != nil {
		return nil, ErrOpen
	}
	return out, nil
}
