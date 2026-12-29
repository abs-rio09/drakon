package orders

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"regexp"
)

// orderAlphabet has 32 characters: no 0/O and no 1/I, so a number read out
// on the phone is never misheard. 32 is a power of two, so "byte & 31"
// picks every character with exactly the same chance.
const orderAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

// NewOrderNumber returns "DRK-" + 6 random characters, e.g. DRK-7K3Q9P.
// 32^6 = about 1 billion possibilities, so guessing someone's number is hard.
func NewOrderNumber() string {
	b := make([]byte, 6)
	rand.Read(b) // crypto/rand: never fails on supported systems
	out := []byte("DRK-")
	for _, x := range b {
		out = append(out, orderAlphabet[x&31])
	}
	return string(out)
}

// NewTrackToken returns a secret token (shown to the buyer once) and its
// SHA-256 hash (the only thing stored). Someone who reads the database can
// not use the hash to track or cancel an order.
func NewTrackToken() (token string, hash []byte) {
	b := make([]byte, 32)
	rand.Read(b)
	token = base64.RawURLEncoding.EncodeToString(b)
	return token, HashToken(token)
}

func HashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// requestKeyRe: what the website sends (a UUID), with room for another kind
// of random text. Too short would be easy to repeat by accident.
var requestKeyRe = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)

// requestKeyHash names one press of "Place order": the browser's random key
// plus every detail of the order. Sent again with nothing changed, it is the
// same hash; a changed address or cart gives another one. No key: nil.
func requestKeyHash(key string, in Checkout, lines []Line) ([]byte, error) {
	if key == "" {
		return nil, nil
	}
	if !requestKeyRe.MatchString(key) {
		return nil, &InputError{Code: "BAD_REQUEST_KEY", Message: "This order could not be read. Please reload the page and try again."}
	}
	in.Items = lines
	details, err := json.Marshal(in)
	if err != nil {
		return nil, fmt.Errorf("request key: %w", err)
	}
	sum := sha256.Sum256(append([]byte(key+"\n"), details...))
	return sum[:], nil
}
