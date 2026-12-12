package orders

import (
	"strings"
	"testing"

	"github.com/abs-rio09/drakon/api/internal/settings"
)

func goodCheckout() Checkout {
	area := int64(1)
	return Checkout{
		Name: "Rahim Uddin", Phone: "01712345678", DeliveryAreaID: &area,
		Area: "Mirpur 10", Address: "House 12, Road 5, Block C, near the mosque",
	}
}

var testSettings = settings.Settings{CourierNoteMaxChars: 200, GiftNoteMaxChars: 150}

// Every checkout box refuses what it must, on its own field (the website
// shows the message under that box). The happy form passes.
func TestCheckoutValidateEachField(t *testing.T) {
	ok := goodCheckout()
	if errs := ok.Validate(testSettings); len(errs) != 0 {
		t.Fatalf("a good form: %v", errs)
	}
	cases := []struct {
		name  string
		edit  func(c *Checkout)
		field string
	}{
		{"name of one letter", func(c *Checkout) { c.Name = " R " }, "name"},
		{"name too long", func(c *Checkout) { c.Name = strings.Repeat("ন", 101) }, "name"},
		{"no phone", func(c *Checkout) { c.Phone = "  " }, "phone"},
		{"landline", func(c *Checkout) { c.Phone = "029123456" }, "phone"},
		{"bad email", func(c *Checkout) { c.Email = "rahim@mail" }, "email"},
		{"email too long", func(c *Checkout) { c.Email = strings.Repeat("a", 250) + "@x.com" }, "email"},
		{"no district", func(c *Checkout) { c.DeliveryAreaID = nil }, "district"},
		{"district id 0", func(c *Checkout) { zero := int64(0); c.DeliveryAreaID = &zero }, "district"},
		{"no area", func(c *Checkout) { c.Area = "   " }, "area"},
		{"area too long", func(c *Checkout) { c.Area = strings.Repeat("a", 101) }, "area"},
		{"short address", func(c *Checkout) { c.Address = "Mirpur" }, "address"},
		{"address too long", func(c *Checkout) { c.Address = strings.Repeat("a", 501) }, "address"},
		{"courier note over the setting", func(c *Checkout) { c.CourierNote = strings.Repeat("n", 201) }, "courierNote"},
		{"gift without a name", func(c *Checkout) { c.IsGift, c.GiftPhone = true, "01812345678" }, "giftName"},
		{"gift name too long", func(c *Checkout) { c.IsGift, c.GiftName, c.GiftPhone = true, strings.Repeat("a", 101), "01812345678" }, "giftName"},
		{"gift without a phone", func(c *Checkout) { c.IsGift, c.GiftName = true, "Karim" }, "giftPhone"},
		{"gift phone wrong", func(c *Checkout) { c.IsGift, c.GiftName, c.GiftPhone = true, "Karim", "12345" }, "giftPhone"},
		{"gift note over the setting", func(c *Checkout) {
			c.IsGift, c.GiftName, c.GiftPhone, c.GiftNote = true, "Karim", "01812345678", strings.Repeat("g", 151)
		}, "giftNote"},
	}
	for _, tc := range cases {
		c := goodCheckout()
		tc.edit(&c)
		errs := c.Validate(testSettings)
		if errs[tc.field] == "" || len(errs) != 1 {
			t.Errorf("%s: errors = %v, want only %s", tc.name, errs, tc.field)
		}
	}
}

// Limits count letters, not bytes: a Bangla address of 400 letters (1,200
// bytes) is fine.
func TestCheckoutLimitsCountLetters(t *testing.T) {
	c := goodCheckout()
	c.Address = strings.Repeat("ঠ", 400)
	c.Name = strings.Repeat("ক", 100)
	if errs := c.Validate(testSettings); len(errs) != 0 {
		t.Fatalf("Bangla text within the limits: %v", errs)
	}
}

// What is saved is clean: trimmed text, the phone in one form, and no gift
// details when the gift box was unticked.
func TestCheckoutValidateCleansWhatIsSaved(t *testing.T) {
	c := goodCheckout()
	c.Name, c.Phone, c.Area = "  Rahim Uddin ", "+880 1712-345678", " Mirpur 10 "
	c.IsGift, c.GiftName, c.GiftPhone, c.GiftNote = true, " Karim ", "(181) 234-5678", " Happy Eid "
	if errs := c.Validate(testSettings); len(errs) != 0 {
		t.Fatalf("errors: %v", errs)
	}
	if c.Name != "Rahim Uddin" || c.Phone != "01712345678" || c.Area != "Mirpur 10" ||
		c.GiftName != "Karim" || c.GiftPhone != "01812345678" || c.GiftNote != "Happy Eid" {
		t.Fatalf("cleaned = %+v", c)
	}

	c = goodCheckout()
	c.IsGift, c.GiftName, c.GiftPhone, c.GiftNote, c.HidePrices = false, "Karim", "01812345678", "Typed, then unticked", true
	if errs := c.Validate(testSettings); len(errs) != 0 {
		t.Fatalf("errors: %v", errs)
	}
	if c.GiftName != "" || c.GiftPhone != "" || c.GiftNote != "" || c.HidePrices {
		t.Fatalf("gift details kept after unticking: %+v", c)
	}
}
