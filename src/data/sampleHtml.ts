/**
 * Realistic sample HTML fixture (Civic Transit Portal) scanned LIVE through the exact same
 * server-side HTML/DOM scanner engine as any user-submitted URL or upload.
 */
export const SAMPLE_CIVIC_PORTAL_URL = 'https://sample-civic-portal.local/departures';

export const SAMPLE_CIVIC_PORTAL_HTML = `<!doctype html>
<html>
<head>
  <title>Portal</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <script src="/assets/analytics-sync.js"></script>
  <link rel="stylesheet" href="/assets/theme.css">
</head>
<body>
  <header class="sticky-top">
    <img src="/assets/city-transit-logo.png">
    <nav>
      <a href="/routes">Routes</a>
      <a href="/tickets" target="_blank">Buy Tickets</a>
      <a href="/alerts">Service Alerts</a>
      <button class="icon-btn" onclick="openSearch()">
        <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="11" cy="11" r="7"/></svg>
      </button>
    </nav>
  </header>

  <div class="content-shell">
    <h1>Live Regional Transit Updates</h1>
    <img src="/assets/station-hero.jpg" alt="image">
    <p>Check platform changes, fare zones, and planned maintenance across metro lines. <a href="/maintenance">Click here</a> for the weekend schedule or <a href="/fares">read more</a>.</p>

    <h3>Subscribe to Delay Alerts</h3>
    <form action="/subscribe" method="post">
      <input type="text" name="fullName" placeholder="Full name" required>
      <input type="email" name="email" placeholder="you@example.org" required>
      <label for="lineSelect">Preferred Line</label>
      <select id="lineSelect" name="line">
        <option value="m1">Line M1 Central</option>
        <option value="m2">Line M2 Harbor</option>
      </select>
      <div class="submit-row" onclick="submitAlerts()" tabindex="2">Save Alert Preferences</div>
    </form>

    <h4></h4>
    <table class="schedule-table">
      <tr><td>M1</td><td>Central Station</td><td>4 min</td></tr>
      <tr><td>M2</td><td>Harbor Dock</td><td>9 min</td></tr>
    </table>
    <iframe src="https://maps.example.org/embed"></iframe>
  </div>
</body>
</html>`;
