// Package words builds small pieces of English for messages people read.
package words

import "strconv"

// Count is a number with its word, singular only for exactly 1:
// Count(1, "hour") = "1 hour", Count(48, "hour") = "48 hours". The admin can
// set hours, days and minutes in Admin > Settings down to 1.
func Count(n int, singular string) string {
	if n == 1 {
		return "1 " + singular
	}
	return strconv.Itoa(n) + " " + singular + "s"
}
