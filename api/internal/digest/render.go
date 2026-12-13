package digest

import (
	"bytes"
	"fmt"
	"html/template"
	"strings"

	"github.com/abs-rio09/drakon/api/internal/words"
)

// ProductLine: "Flame keyring: 64 of 100 interested (+12 this week), about 21 days to go".
func ProductLine(p Product) string {
	s := fmt.Sprintf("%s: %d of %d interested (+%d this week)", p.Name, p.Interested, p.Goal, p.ThisWeek)
	switch {
	case p.Status != "COMING_SOON":
		return s
	case p.DaysToGoal == 0:
		return s + ", goal reached"
	case p.DaysToGoal > 0:
		return s + ", about " + words.Count(p.DaysToGoal, "day") + " to the goal"
	}
	return s
}

func milestoneLine(name string, percent, interested, goal int32) string {
	if percent >= 100 {
		return fmt.Sprintf("%s reached its goal (%d of %d)", name, interested, goal)
	}
	return fmt.Sprintf("%s passed %d%% of its goal (%d of %d)", name, percent, interested, goal)
}

func moneyLine(label string, m Money) string {
	return fmt.Sprintf("%s: %s, %s", label, words.Count(int(m.Orders), "order"), taka(m.Paisa))
}

// section is one block of the email: a heading and its lines.
type section struct {
	Title string
	Lines []string
}

func sections(d Digest) []section {
	var out []section
	if d.HasVisits {
		out = append(out, section{"Visitors", []string{
			fmt.Sprintf("%d visitors (%s against the week before), %d page views", d.Week.Visitors, Change(d.Week.Visitors, d.Prev.Visitors), d.Week.Views),
			"Time on the site: " + Duration(d.Week.AvgTimeMs) + " per visitor",
		}})
		if len(d.Sources) > 0 {
			s := section{Title: "Where they came from"}
			for _, k := range d.Sources {
				s.Lines = append(s.Lines, fmt.Sprintf("%s: %s", k.Label, words.Count(int(k.Views), "view")))
			}
			out = append(out, s)
		}
		if len(d.Pages) > 0 {
			s := section{Title: "Most viewed pages"}
			for _, k := range d.Pages {
				s.Lines = append(s.Lines, fmt.Sprintf("%s: %s", k.Label, words.Count(int(k.Views), "view")))
			}
			out = append(out, s)
		}
	}
	board := section{Title: "Interest board"}
	for _, p := range d.Board {
		board.Lines = append(board.Lines, ProductLine(p))
	}
	if len(board.Lines) == 0 {
		board.Lines = []string{"No Coming soon products yet."}
	}
	out = append(out, board)
	if len(d.Milestones) > 0 {
		s := section{Title: "Milestones this week"}
		for _, m := range d.Milestones {
			s.Lines = append(s.Lines, milestoneLine(m.Name, m.Percent, m.Interested, m.Goal))
		}
		out = append(out, s)
	}
	out = append(out, section{"Orders", []string{moneyLine("Placed", d.Placed), moneyLine("Delivered (cash collected)", d.Delivered)}})
	if len(d.Tips) > 0 {
		out = append(out, section{"Suggestions", d.Tips})
	}
	return out
}

// Text is the plain-text email.
func Text(d Digest, adminURL string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "DRAKON weekly digest, %s\n", Period(d))
	for _, s := range sections(d) {
		fmt.Fprintf(&b, "\n%s\n", s.Title)
		for _, l := range s.Lines {
			fmt.Fprintf(&b, "- %s\n", l)
		}
	}
	if adminURL != "" {
		fmt.Fprintf(&b, "\nMore in Admin > Insights > Business: %s\n", adminURL)
	}
	return b.String()
}

// html/template escapes product names, so a name with < or & stays text.
var page = template.Must(template.New("digest").Parse(`<!doctype html>
<html><body style="margin:0;padding:24px;background:#f6f3ee;color:#0a0f1b;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5">
<div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 4px;font-size:13px;color:#555">DRAKON weekly digest</p>
<h1 style="margin:0 0 16px;font-size:22px">{{.Period}}</h1>
{{range .Sections}}<h2 style="margin:20px 0 6px;font-size:16px">{{.Title}}</h2>
<ul style="margin:0;padding-left:20px">{{range .Lines}}<li>{{.}}</li>{{end}}</ul>
{{end}}{{if .AdminURL}}<p style="margin:24px 0 0"><a href="{{.AdminURL}}" style="color:#b5520f">Open Admin &gt; Insights &gt; Business</a></p>{{end}}
<p style="margin:24px 0 0;font-size:12px;color:#777">Sent every Monday at 9 AM by your DRAKON server. To stop it, remove DIGEST_EMAIL on Render.</p>
</div></body></html>`))

// HTML is the same email for mail apps that show formatting.
func HTML(d Digest, adminURL string) (string, error) {
	var b bytes.Buffer
	err := page.Execute(&b, map[string]any{"Period": Period(d), "Sections": sections(d), "AdminURL": adminURL})
	return b.String(), err
}
