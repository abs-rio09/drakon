package httpapi

import (
	"fmt"
	"testing"
	"time"
)

func TestAdminTodayInbox(t *testing.T) {
	s := newTestServer(t, true)
	c := loginOwner(t, s)

	// An empty day: nothing to call, no goal reached.
	status, body := c.do("GET", "/api/admin/today", nil)
	if status != 200 || body["firstCancelsAt"] != nil || len(list(body, "goalsReached")) != 0 || num(body["codConfirmHours"]) != 48 {
		t.Fatalf("empty today: %d %v", status, body)
	}
	if _, ok := body["numbers"].(map[string]any)["counts"]; !ok {
		t.Fatalf("today has no numbers: %v", body)
	}
	if _, ok := body["lowStock"].(map[string]any)["threshold"]; !ok {
		t.Fatalf("today has no low stock: %v", body)
	}

	// Two orders to call: the older one cancels first (placed 40 h ago,
	// 48 h to confirm = 8 h left).
	ball := variantID(t, "BALL-5")
	older, _ := placeTestOrder(t, s, "01711111111", line(ball, 1))
	exec(t, "UPDATE orders SET created_at = now() - interval '40 hours' WHERE order_number = $1", older)
	placeTestOrder(t, s, "01822222222", line(ball, 1))

	// One demo reaches its goal of 2, another does not.
	won, _ := comingSoon(t, c, "Won demo")
	comingSoon(t, c, "Slow demo")
	c.do("PUT", fmt.Sprintf("/api/admin/products/%d/interest-goal", won), map[string]any{"goal": 2})
	for i := 1; i <= 2; i++ {
		interest(t, s, "won-demo", map[string]any{"visitorKey": visitorKey(i)})
	}
	interest(t, s, "slow-demo", map[string]any{"visitorKey": visitorKey(9)})

	_, body = c.do("GET", "/api/admin/today", nil)
	counts := body["numbers"].(map[string]any)["counts"].(map[string]any)
	if num(counts["PENDING"]) != 2 || num(body["comingSoon"]) != 2 {
		t.Fatalf("today: %v", body)
	}
	at, err := time.Parse(time.RFC3339Nano, fmt.Sprint(body["firstCancelsAt"]))
	if left := time.Until(at); err != nil || left < 7*time.Hour || left > 9*time.Hour {
		t.Fatalf("firstCancelsAt = %v (%v)", body["firstCancelsAt"], err)
	}
	goals := list(body, "goalsReached")
	if len(goals) != 1 || fmt.Sprint(goals[0]) != fmt.Sprintf("map[goal:2 id:%d interested:2 name:Won demo]", won) {
		t.Fatalf("goalsReached = %v", goals)
	}
}
