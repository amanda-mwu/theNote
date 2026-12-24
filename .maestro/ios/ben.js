// Asks the journeys' server for something Ben does, or for the front door to close or open: tools/ios/door.mjs.
var args = { kind: typeof KIND === 'undefined' ? null : KIND, body: typeof BODY === 'undefined' ? null : BODY, question: typeof QUESTION === 'undefined' ? null : QUESTION };
var query = Object.keys(args).filter(function (k) { return args[k]; }).map(function (k) { return k + '=' + encodeURIComponent(args[k]); }).join('&');
var reply = json(http.get('http://127.0.0.1:55330/' + DO + '?' + query).body);
if (!reply.ok) throw new Error(DO + ': ' + reply.error);
output.ben = reply.value;
