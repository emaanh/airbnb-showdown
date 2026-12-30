# Spring 2027 Retreat Showdown

GitHub Pages serves the closed Fall ballot at the root and the new ballot at
`/airbnb-showdown/spring27/`. Add `?preview` to try it without storage or network votes.
An empty collector URL keeps regular voting closed.

The 11 entries in spring27/data.js use permanent IDs matching the Spring
Rankings tab. Each gallery leads with the strongest of three views covering exterior, gathering space and outdoor features.
Distances are approximate. Don't renumber IDs when rearranging properties.

The Spring spreadsheet has its own bound Apps Script (apps-script.gs).
Deploy it as a web app running as the owner, accessible to anyone. Run
authorizeSpring once as owner to authorize the current spreadsheet, then
put the deployed /exec URL in spring27/config.js. Never use Fall's endpoint.
The Votes columns are Vote ID, Submitted, Voter, Left, Right, Winner, Loser,
Session and Round. Rankings uses win rate. Keep both tabs private.

The browser balances appearances across 25 distinct pairs and 10 optional
bonus pairs. A Bradley–Terry model estimates the voter's top three. Resume
uses the same browser and name. Each vote has a unique ID for safe retries.
