// @OnlyCurrentDoc
function authorizeSpring() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Votes').getLastRow();
}
function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
function doGet(e) {
  if (e.parameter.results === '1') {
    var rankings = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Rankings');
    var standings = rankings.getRange(2, 3, rankings.getLastRow() - 1, 3).getValues()
      .map(function(r){return {id:r[0], wins:r[1], losses:r[2]};});
    return reply({ok:true, standings:standings});
  }
  if (!e.parameter.session) return reply({ok:true,season:'spring27',rows:authorizeSpring() > 0});
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Votes');
  var votes = sheet.getDataRange().getDisplayValues().slice(1)
    .filter(function(r){return r[7] === e.parameter.session;})
    .map(function(r){return {vote_id:r[0],left:r[3],right:r[4],winner:r[5]};});
  return reply({ok:true,votes:votes});
}
function doPost(e) {
  var lock = LockService.getDocumentLock() || LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var d = JSON.parse(e.postData.contents);
    var valid = function(id){return /^s27f-(0[1-9]|1[0-9]|20)$/.test(id);};
    var token = /^[a-z0-9-]{12,64}$/i;
    if (!token.test(d.session) || !token.test(d.vote_id)) return reply({ok:false});
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Votes');
    var match = sh.getRange('A:A').createTextFinder(d.vote_id).matchEntireCell(true).findNext();
    if (d.action === 'undo') {
      if (match && sh.getRange(match.getRow(),8).getValue() === d.session) sh.deleteRow(match.getRow());
    } else if (d.action === 'vote' && !match) {
      if (!valid(d.left_id) || !valid(d.right_id) || d.left_id===d.right_id ||
          ![d.left_id,d.right_id].includes(d.winner_id) || !(d.n>=1 && d.n<=35)) return reply({ok:false});
      sh.appendRow([d.vote_id,new Date(),"'"+String(d.voter).slice(0,40),d.left_id,d.right_id,d.winner_id,d.winner_id===d.right_id?d.left_id:d.right_id,d.session,Number(d.n)]);
    } else if (!match) return reply({ok:false});
    SpreadsheetApp.flush();
    return reply({ok:true});
  } finally {lock.releaseLock();}
}
