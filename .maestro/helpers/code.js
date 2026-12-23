// Newest eight-digit code for EMAIL in the local mail catcher, newer than the one used before.
var base = 'http://127.0.0.1:55324/api/v1';
var code = null;
for (var i = 0; i < 40 && !code; i++) {
  var found = json(http.get(base + '/search?query=' + encodeURIComponent('to:' + EMAIL)).body);
  if (found.messages && found.messages.length > 0 && found.messages[0].ID !== output.lastMail) {
    var mail = json(http.get(base + '/message/' + found.messages[0].ID).body);
    var match = /\b(\d{8})\b/.exec(mail.Text || mail.HTML);
    if (match && Date.now() - Date.parse(found.messages[0].Created) < 60000) {
      code = match[1];
      output.lastMail = found.messages[0].ID;
    }
  }
}
if (!code) throw new Error('No fresh code arrived for ' + EMAIL);
output.code = code;
