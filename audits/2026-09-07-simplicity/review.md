# ONYA simplicity and user-flow review

Reviewed 7 September 2026 using the current local app on port 8083. Recommendation only; no application code changed.

## Verdict

ONYA has a good restrained foundation, especially driver Home, Activity and the guide chooser. The main problem is how much secondary information precedes the action, and how often users must interpret inconsistent language or status. Simplify the information order before another visual redesign.

## Captured steps and recommendations

| Step | Screen | Health | Keep / simplify / move / remove |
|---|---|---|---|
| 1 | Driver Home | Clear focus, status problem | Keep one next-stop card and map. Reduce map height so Navigate is visible on entry. Use the same pickup-readiness state as delivery details. Show Southport instead of broad Gold Coast. |
| 2 | Find jobs | Too much preamble | Replace the large blue live banner with one compact route/time row and Edit. Keep job count once. Remove aggregate Route value from the main hierarchy: it can look like achievable earnings. Move capacity into run settings. Show jobs immediately. |
| 3 | Plan your run | Clear start, misleading entry | Keep When first, origin/destination and return option. The Adjust my run link opened a Yamba–Southport setup while Find jobs showed Gold Coast–Murwillumbah. Make edit versus new-run intent explicit and preserve the chosen run. |
| 4 | Corridor selection | Highest decision burden | Keep route flexibility. Summarise selected towns and tuck the dozens of chips behind Edit pickup areas. Default sensibly from the actual route. Keep return timing/capacity in one optional section with a visible summary of both legs before saving. |
| 5 | Carrier Account | Too many purposes mixed | Lead with earnings, rating and verification. Collapse work focus to a summary row with Edit. Move detailed performance, reviews and earnings history into drill-downs. Remove redundant Return to run when Home is persistent. Replace Signals in copy with the visible Find jobs label. |
| 6 | Activity | Strongest list pattern | Keep Active before History and compact job rows. Make next action explicit, such as Waiting for pickup or Continue delivery. Show the driver's net earning consistently, with gross job price labelled where relevant. |
| 7 | Delivery workspace | Important action buried | Move Next step above the map and secondary details. Show only evidence required for the current stage; put the existing proof timeline behind View evidence. Open messages through Message, while keeping unread state visible. Keep Help accessible. Remove duplicate live-position sections. |
| 8 | Sender home | Clear CTA, competing content | Keep Post a delivery and active requests. Move review reminders below active work. Move nearby carriers to its existing tab. Rename Queue to Active deliveries or omit it when zero. Put sign-out in Account. |
| 9 | Post item | Heavy first step | Keep step progress. Ask item and rough size/weight first; expose handling requirements when needed. Group quantity/unit and optional detail. Remove technical copy about a private evidence bucket. Preserve required value and cold-chain fields before confirmation, with plain explanations. |
| 10 | Business runs | Too much empty dashboard | For no saved runs, show one first-run action and a short explanation. Hide empty totals/calendar until useful. Show Business primarily for business users; provide an Account entry for others. Create business run currently targets the generic item form, so explain or retain the business intent through it. |
| 11 | Guide chooser | Good | Keep three plain-language paths, short descriptions and Skip. This is a useful model for restrained hierarchy elsewhere. |

## Status and trust issues to fix first

- Home said “Next pickup is ready”; opening its associated delivery said “Waiting for pickup readiness.” These cannot both guide the driver correctly.
- The delivery displayed “Live position” alongside “Updated 59008 min ago.” Use “Last known location” when stale and hide a live indicator until fresh data is available.
- Home showed stop 2 of 6 while the delivery showed 01 of 07. These may describe different things, but neither explains the distinction. Label counts or remove the less useful one.
- Find jobs promoted an “RLS test seafood order.” Keep internal testing data out of the consumer demo feed.
- Account displayed Not verified and Power carrier together. Distinguish identity verification from experience so the badge does not imply verification.

## Proposed navigation

Sender: Home · Deliveries · Account. Place carrier discovery as a secondary option when posting or exploring delivery options. Business lives in Account and becomes prominent for business users.

Driver: Home · Find jobs · Activity · Account. Keep the existing four destinations. Put a consistent Send / Drive mode switch in Account, with a clear current mode. Use driver or carrier consistently across product copy.

## Recommended implementation order

1. Correct readiness, stale location and ambiguous counters; these affect decisions.
2. Compact Find jobs and collapse the corridor editor. These offer the clearest reduction in scrolling and choices.
3. Reorder delivery workspace around the current action, then simplify Account.
4. Simplify sender home and item entry, preserving required details and drafts.
5. Tune navigation only after validating sender and driver journeys with representative users.

## Acceptance targets

- On entry to Home or a delivery, the next useful action is visible without scrolling at a representative phone viewport.
- Find jobs shows meaningful job information before promotional or aggregate statistics.
- A routine run can be saved without opening the corridor editor; custom towns remain available.
- Home, Activity and delivery details agree on the same job's next action.
- Existing payment, evidence, safety, business and return-trip capabilities remain discoverable at the relevant moment.

## Evidence and limits

This is a current-screen walkthrough, not a completed transaction test or measured usability study. Browser screenshots are 1422×800 with the app's own narrow content layouts, not a physical iPhone test. Sender view used the current carrier demo identity and therefore showed zero owned requests; this does not establish the populated sender experience. Later posting steps, offer acceptance, payment, completed handoff and authentication were not submitted in this review. No delivery, payment, profile or run was saved.

Visible accessibility strengths: text-labelled bottom navigation, readable primary headings and generous primary actions. Risks: small secondary copy, inconsistent selected-state information in the accessibility tree (visually selected chips were reported as value 0), and some icon-only account controls. Screen reader, keyboard, dynamic text and contrast measurements remain to be tested; no compliance claim is made.

## Screenshots

### 1. Driver Home
![Driver Home](01-driver-home.png)

### 2. Find jobs
![Find jobs](02-find-jobs.png)

### 3. Plan run
![Plan run](03-plan-run.png)

### 4. Corridor
![Corridor](04-corridor.png)

### 5. Account
![Account](05-account.png)

### 6. Activity
![Activity](06-activity.png)

### 7. Delivery
![Delivery](07-delivery.png)

### 8. Sender home
![Sender home](08-sender-home.png)

### 9. Item entry
![Item entry](09-post-item.png)

### 10. Business
![Business](10-business.png)

### 11. Guide
![Guide](11-guide.png)
