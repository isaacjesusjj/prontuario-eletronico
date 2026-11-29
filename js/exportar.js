/* =========================================================
   exportar.js — gera arquivos para baixar: planilha do Excel
   (.xlsx), CSV e JSON. O PDF é a impressão da própria tela
   (window.print; o navegador oferece "Salvar como PDF").

   Tudo é feito aqui, no navegador, sem biblioteca de fora (a
   política de segurança do site não carrega scripts de terceiros).
   Os dados chegam sempre no mesmo formato, uma lista de tabelas:
     [{ nome: 'Resumo', colunas: ['Indicador', 'Valor'], linhas: [['Atendidos', 12], ...] }]
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.exportar = (function () {
  // ---------- Baixar ----------
  function baixar(nomeArquivo, conteudo, tipo) {
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 4000);
  }

  // ---------- CSV ----------
  // Separador ";" (o Excel em português espera assim), BOM no começo (acentos certos no Excel) e proteção
  // contra fórmula: célula que começa com = + - @ ganha um apóstrofo na frente (OWASP, "CSV injection").
  function celulaCsv(v) {
    var t = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  }
  function linhasCsv(linhas) { return linhas.map(function (l) { return l.map(celulaCsv).join(';'); }).join('\r\n'); }
  // Várias tabelas num arquivo só: título de cada uma, cabeçalho, linhas e uma linha em branco entre elas
  function csv(titulo, tabelas) {
    var linhas = [[titulo]];
    tabelas.forEach(function (t) {
      linhas.push([]);
      if (tabelas.length > 1) linhas.push([t.nome]);
      linhas.push(t.colunas);
      linhas = linhas.concat(t.linhas);
    });
    return '﻿' + linhasCsv(linhas);
  }

  // ---------- JSON ----------
  function json(objeto) { return JSON.stringify(objeto, null, 2); }

  // ---------- Planilha do Excel (.xlsx) ----------
  // Um .xlsx é um arquivo ZIP com alguns XML dentro (padrão Office Open XML). Cada tabela vira uma aba;
  // a primeira linha (cabeçalho) sai em negrito. Texto vai como "inlineStr": nunca vira fórmula.
  function xml(t) {
    return String(t === undefined || t === null ? '' : t)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')   // caracteres de controle não valem em XML
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function letraColuna(n) {   // 0 → A, 25 → Z, 26 → AA
    var s = '';
    for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
    return s;
  }
  function celulaXlsx(valor, ref, negrito) {
    var estilo = negrito ? ' s="1"' : '';
    if (typeof valor === 'number' && isFinite(valor)) return '<c r="' + ref + '"' + estilo + '><v>' + valor + '</v></c>';
    return '<c r="' + ref + '" t="inlineStr"' + estilo + '><is><t xml:space="preserve">' + xml(valor) + '</t></is></c>';
  }
  function aba(tabela) {
    var todas = [tabela.colunas].concat(tabela.linhas);
    var larguras = tabela.colunas.map(function (_, c) {
      return Math.min(60, Math.max.apply(null, todas.map(function (l) { return String(l[c] === undefined ? '' : l[c]).length; })) + 2);
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<cols>' + larguras.map(function (w, c) { return '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + todas.map(function (linha, r) {
        return '<row r="' + (r + 1) + '">' + linha.map(function (v, c) { return celulaXlsx(v, letraColuna(c) + (r + 1), r === 0); }).join('') + '</row>';
      }).join('') + '</sheetData></worksheet>';
  }
  // Nome de aba: até 31 caracteres, sem : \ / ? * [ ] (regra do Excel), sem repetir
  function nomesDasAbas(tabelas) {
    var usados = {};
    return tabelas.map(function (t, i) {
      var n = String(t.nome || 'Tabela ' + (i + 1)).replace(/[:\\\/?*\[\]]/g, ' ').slice(0, 31).trim() || 'Tabela ' + (i + 1);
      while (usados[n.toLowerCase()]) n = n.slice(0, 28) + ' ' + (i + 1);
      usados[n.toLowerCase()] = 1;
      return n;
    });
  }
  function xlsx(tabelas) {
    var nomes = nomesDasAbas(tabelas);
    var NS = 'http://schemas.openxmlformats.org/';
    var arquivos = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="' + NS + 'package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        tabelas.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
        '</Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + NS + 'package/2006/relationships">' +
        '<Relationship Id="rId1" Type="' + NS + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + NS + 'officeDocument/2006/relationships"><sheets>' +
        nomes.map(function (n, i) { return '<sheet name="' + xml(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="' + NS + 'package/2006/relationships">' +
        tabelas.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + NS + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (tabelas.length + 1) + '" Type="' + NS + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      // Dois estilos: o normal (0) e o negrito do cabeçalho (1)
      ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' + NS + 'spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>']
    ].concat(tabelas.map(function (t, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', aba(t)]; }));
    return zip(arquivos);
  }

  // ---------- ZIP sem compressão ("store") ----------
  // O formato ZIP guarda, para cada arquivo, um cabeçalho, o conteúdo e um CRC-32 (soma de conferência);
  // no fim, um índice ("diretório central"). Sem compressão o código fica curto, e uma planilha de
  // indicadores tem poucos KB.
  var TABELA_CRC = (function () {
    var t = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(arquivos) {
    var utf8 = new TextEncoder(), partes = [], central = [], posicao = 0;
    var agora = new Date();
    var hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1);
    var dia = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
    function cabecalho(tamanho) { return new DataView(new ArrayBuffer(tamanho)); }
    arquivos.forEach(function (a) {
      var nome = utf8.encode(a[0]), dados = utf8.encode(a[1]), crc = crc32(dados);
      var local = cabecalho(30);
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);   // 0x0800: nomes em UTF-8
      local.setUint16(8, 0, true); local.setUint16(10, hora, true); local.setUint16(12, dia, true);
      local.setUint32(14, crc, true); local.setUint32(18, dados.length, true); local.setUint32(22, dados.length, true);
      local.setUint16(26, nome.length, true); local.setUint16(28, 0, true);
      var dir = cabecalho(46);
      dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); dir.setUint16(6, 20, true); dir.setUint16(8, 0x0800, true);
      dir.setUint16(10, 0, true); dir.setUint16(12, hora, true); dir.setUint16(14, dia, true);
      dir.setUint32(16, crc, true); dir.setUint32(20, dados.length, true); dir.setUint32(24, dados.length, true);
      dir.setUint16(28, nome.length, true); dir.setUint32(42, posicao, true);
      partes.push(new Uint8Array(local.buffer), nome, dados);
      central.push(new Uint8Array(dir.buffer), nome);
      posicao += 30 + nome.length + dados.length;
    });
    var tamanhoCentral = central.reduce(function (t, p) { return t + p.length; }, 0);
    var fim = cabecalho(22);
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamanhoCentral, true); fim.setUint32(16, posicao, true);
    var todas = partes.concat(central, [new Uint8Array(fim.buffer)]);
    var saida = new Uint8Array(todas.reduce(function (t, p) { return t + p.length; }, 0)), i = 0;
    todas.forEach(function (p) { saida.set(p, i); i += p.length; });
    return saida;
  }

  // ---------- Os formatos oferecidos no menu "Exportar" ----------
  var FORMATOS = {
    xlsx: { nome: 'Planilha do Excel', extensao: '.xlsx', tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    csv: { nome: 'Planilha CSV', extensao: '.csv', tipo: 'text/csv;charset=utf-8' },
    json: { nome: 'Dados em JSON', extensao: '.json', tipo: 'application/json;charset=utf-8' },
    pdf: { nome: 'PDF', extensao: 'imprimir ou salvar' }
  };

  return { baixar: baixar, celulaCsv: celulaCsv, linhasCsv: linhasCsv, csv: csv, json: json, xlsx: xlsx, zip: zip, crc32: crc32, FORMATOS: FORMATOS };
})();
