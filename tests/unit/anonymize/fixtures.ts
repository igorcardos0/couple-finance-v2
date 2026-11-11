/** Amostras sintéticas (nenhum dado real) usadas nos testes do anonimizador. */
export const OFX_SAMPLE = [
  'OFXHEADER:100',
  'CHARSET:1252',
  '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>',
  '<BANKACCTFROM><BANKID>0260<BRANCHID>0001<ACCTID>123456789</BANKACCTFROM>',
  '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103000000[-3:BRT]<TRNAMT>-45.90<FITID>ABC123',
  '<MEMO>Transferência enviada pelo Pix - JOAO PEREIRA DA SILVA - 123.456.789-09 - BCO X</STMTTRN>',
  '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104000000[-3:BRT]<TRNAMT>-12.90<FITID>ABC124',
  '<MEMO>AGATHA S OLIVEIRA</STMTTRN>',
].join('\r\n');

export const OPTS = { names: ['Agatha Silva Oliveira'], seed: 'teste' };
