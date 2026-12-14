package totp

import (
	"crypto/rand"
	"crypto/sha256"
	"strings"
)

// Backup codes: for when the phone is lost. Each works once. They are long
// random words, so a plain SHA-256 hash is enough to store them (nobody can
// guess 50 random bits, unlike a password).

const (
	BackupCount = 10
	// Letters without look-alikes (no 0/O, 1/l/I).
	backupAlphabet = "abcdefghjkmnpqrstuvwxyz23456789"
	backupLen      = 10 // shown as xxxxx-xxxxx
)

// NewBackupCodes returns BackupCount codes like "k7m2p-x9qrt".
func NewBackupCodes() []string {
	out := make([]string, BackupCount)
	for i := range out {
		b := make([]byte, backupLen)
		for j := range b {
			b[j] = backupAlphabet[randIndex(len(backupAlphabet))]
		}
		out[i] = string(b[:5]) + "-" + string(b[5:])
	}
	return out
}

// randIndex: a uniform random number below n (rejects the biased top).
func randIndex(n int) int {
	limit := 256 - 256%n
	var one [1]byte
	for {
		rand.Read(one[:])
		if int(one[0]) < limit {
			return int(one[0]) % n
		}
	}
}

// NormalizeBackup: "K7M2P X9QRT" and "k7m2p-x9qrt" are the same code.
func NormalizeBackup(code string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(code) {
		if strings.ContainsRune(backupAlphabet, r) || r == '0' || r == '1' || r == 'o' || r == 'l' || r == 'i' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// HashBackup is what the database keeps.
func HashBackup(code string) []byte {
	sum := sha256.Sum256([]byte(NormalizeBackup(code)))
	return sum[:]
}
