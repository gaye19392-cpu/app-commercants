/*
 * Mon Commerce — animation du logo (After Effects 2020 ou plus récent).
 *
 * Utilisation : After Effects > Fichier > Scripts > Exécuter le fichier de script… > ce fichier.
 * Crée dans le projet ouvert (ou un nouveau projet), dossier « 06_Logo_Animation » :
 *   MC_Logo_Anim_16x9  1920×1080, 4 s : YouTube, présentations
 *   MC_Logo_Anim_9x16  1080×1920, 4 s : Reels, TikTok, Shorts, statut WhatsApp
 *   MC_Logo_Anim_1x1   1080×1080, 4 s : publication Instagram, Facebook
 *
 * Déroulé (secondes) :
 *   0,00 – 0,50  le carré vert arrive en grossissant et en tournant, avec un léger rebond
 *   0,30 – 0,90  le contour du « M » se dessine en blanc
 *   0,75 – 1,15  le « M » se remplit, le contour s'efface
 *   1,00 – 1,40  le trait orange s'étire depuis le centre
 *   1,45 – 2,05  le logo se décale pour laisser la place au nom
 *   1,65 – 2,25  « Mon Commerce » apparaît lettre par lettre
 *   1,95 – 2,45  « Ventes · Dettes · Stock » apparaît
 *   2,45 – 4,00  image finale tenue
 *
 * Le « M » et le trait sont dessinés en calques de forme, à la géométrie de l'icône de
 * l'application (mobile/assets/icon.png, design/brand/build-icons.js) : aucune police n'est
 * nécessaire pour le logo. Le nom utilise Inter ExtraBold (https://rsms.me/inter/) si elle est
 * installée, sinon la police par défaut d'After Effects.
 *
 * Pour changer un texte : double-cliquez sur le calque « Nom » ou « Slogan ».
 * Pour changer le rythme : déplacez les clés, ou modifiez T ci-dessous et relancez le script.
 * Aperçu sans After Effects : design/motion/after-effects/renders/MC_Logo_Anim_*.mp4,
 * fabriqué par design/motion/logo-animation/render.js avec les mêmes valeurs.
 */
(function () {
  // Couleurs de design/tokens.json (et du trait orange de l'icône).
  var C = {
    green: [0.106, 0.498, 0.298],   // #1B7F4C
    orange: [0.91, 0.529, 0.055],   // #E8870E
    white: [1, 1, 1],
    ink: [0.059, 0.086, 0.075],     // #0F1613
    grey: [0.42, 0.455, 0.435],     // #6B746F
    paper: [0.953, 0.961, 0.957]    // #F3F5F4
  };

  // Temps clés, en secondes (repris tels quels par l'aperçu render.js).
  var T = {
    squareIn: 0, squarePeak: 0.35, squareEnd: 0.5,
    drawIn: 0.3, drawEnd: 0.9,
    fillIn: 0.75, fillEnd: 1.05, outlineOut: 0.95, outlineEnd: 1.15,
    barIn: 1.0, barEnd: 1.4,
    moveIn: 1.45, moveEnd: 2.05,
    nameIn: 1.65, nameEnd: 2.25,
    tagIn: 1.95, tagEnd: 2.45,
    duration: 4
  };

  // Courbes de la marque (design/motion/README.md), en influence After Effects sortie / entrée.
  var STANDARD = { out: 20, inn: 100 };
  var ENTER = { out: 1, inn: 100 };
  var SOFT = { out: 60, inn: 60 };

  // Géométrie de l'icône, dans un carré de 1024 unités centré sur 0.
  var M_POINTS = [
    [313, 293], [445, 293], [518, 552], [592, 293], [723, 293], [723, 654], [638, 654],
    [640, 365], [553, 654], [483, 654], [396, 368], [398, 654], [313, 654]
  ];
  var BAR = { x1: 349, x2: 675, y: 719, width: 53 };
  var SQUARE = { size: 1024, radius: 236 };

  var LAYOUTS = [
    { name: "MC_Logo_Anim_16x9", w: 1920, h: 1080, logo: 300, mode: "row", nameSize: 120, tagSize: 46, gap: 64 },
    { name: "MC_Logo_Anim_9x16", w: 1080, h: 1920, logo: 380, mode: "column", nameSize: 112, tagSize: 50, gap: 120 },
    { name: "MC_Logo_Anim_1x1", w: 1080, h: 1080, logo: 300, mode: "column", nameSize: 100, tagSize: 44, gap: 104 }
  ];

  if (!app.project) app.newProject();
  var project = app.project;
  app.beginUndoGroup("Mon Commerce : animation du logo");

  function folder(name) {
    for (var i = 1; i <= project.numItems; i++) {
      var it = project.item(i);
      if (it instanceof FolderItem && it.name === name) return it;
    }
    return project.items.addFolder(name);
  }

  function tr(layer, name) { return layer.property("ADBE Transform Group").property(name); }

  /** Pose des clés [temps, valeur] avec une courbe (vitesse nulle aux extrémités). */
  function animate(prop, keys, curve) {
    var k = curve || STANDARD;
    for (var i = 0; i < keys.length; i++) prop.setValueAtTime(keys[i][0], keys[i][1]);
    var dims = prop.value instanceof Array ? prop.value.length : 1;
    if (prop.propertyValueType === PropertyValueType.TwoD_SPATIAL || prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL) dims = 1;
    for (var j = 1; j <= prop.numKeys; j++) {
      var inE = [], outE = [];
      for (var d = 0; d < dims; d++) { inE.push(new KeyframeEase(0, k.inn)); outE.push(new KeyframeEase(0, k.out)); }
      prop.setTemporalEaseAtKey(j, inE, outE);
    }
  }

  function group(parentVectors, name) {
    var g = parentVectors.addProperty("ADBE Vector Group");
    g.name = name;
    return g.property("ADBE Vectors Group");
  }
  function path(items, points, closed) {
    var s = new Shape();
    var v = [];
    for (var i = 0; i < points.length; i++) v.push([points[i][0] - 512, points[i][1] - 512]);
    s.vertices = v;
    s.closed = closed;
    items.addProperty("ADBE Vector Shape - Group").property("ADBE Vector Shape").setValue(s);
  }
  function fill(items, rgb) {
    var f = items.addProperty("ADBE Vector Graphic - Fill");
    f.property("ADBE Vector Fill Color").setValue(rgb);
    return f;
  }
  function stroke(items, rgb, width, roundCaps) {
    var st = items.addProperty("ADBE Vector Graphic - Stroke");
    st.property("ADBE Vector Stroke Color").setValue(rgb);
    st.property("ADBE Vector Stroke Width").setValue(width);
    st.property("ADBE Vector Stroke Line Cap").setValue(roundCaps ? 2 : 1);
    st.property("ADBE Vector Stroke Line Join").setValue(roundCaps ? 2 : 1);
    return st;
  }
  function shapeLayer(cp, name, parent) {
    var l = cp.layers.addShape();
    l.name = name;
    l.parent = parent;
    // After Effects compense le parent : on remet les valeurs locales à zéro.
    tr(l, "ADBE Position").setValue([0, 0]);
    tr(l, "ADBE Scale").setValue([100, 100]);
    tr(l, "ADBE Rotation").setValue(0);
    l.motionBlur = true;
    return { layer: l, root: l.property("ADBE Root Vectors Group") };
  }

  function textLayer(cp, value, size, rgb, bold, justify) {
    var l = cp.layers.addText(value);
    var p = l.property("ADBE Text Properties").property("ADBE Text Document");
    var t = p.value;
    var fonts = bold ? ["Inter-ExtraBold", "Inter-Bold", "Inter-Regular_ExtraBold"] : ["Inter-Medium", "Inter-Regular"];
    for (var i = 0; i < fonts.length; i++) {
      try { t.font = fonts[i]; break; } catch (e) {}
    }
    t.fontSize = size;
    t.fillColor = rgb;
    t.applyFill = true;
    t.applyStroke = false;
    t.tracking = bold ? -20 : 0;
    t.justification = justify;
    p.setValue(t);
    l.motionBlur = true;
    return l;
  }

  /** Apparition lettre par lettre (sélecteur de plage) ; à défaut, un simple fondu. */
  function revealByLetter(layer, t0, t1, offset) {
    try {
      var animators = layer.property("ADBE Text Properties").property("ADBE Text Animators");
      var an = animators.addProperty("ADBE Text Animator");
      an.name = "Apparition";
      var props = an.property("ADBE Text Animator Properties");
      props.addProperty("ADBE Text Opacity").setValue(0);
      props.addProperty("ADBE Text Position 3D").setValue([offset[0], offset[1], 0]);
      // Sélecteur de plage par défaut (forme carrée, lissage 100 %) : chaque lettre en fondu.
      var sel = an.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
      animate(sel.property("ADBE Text Percent Start"), [[t0, 0], [t1, 100]], SOFT);
    } catch (e) {
      animate(tr(layer, "ADBE Opacity"), [[t0, 0], [t1, 100]]);
    }
  }

  function measure(layer, time) { return layer.sourceRectAtTime(time, false); }

  function build(L, parentFolder) {
    var cp = project.items.addComp(L.name, L.w, L.h, 1, T.duration, 30);
    cp.parentFolder = parentFolder;
    cp.bgColor = C.paper;
    cp.motionBlur = true;
    cp.shutterAngle = 180;

    var bg = cp.layers.addSolid(C.paper, "Fond", L.w, L.h, 1);
    bg.locked = true;

    // Contrôle : tout le logo y est rattaché (échelle 100 % = 1024 px).
    var ctrl = cp.layers.addNull(T.duration);
    ctrl.name = "Logo_Controle";
    var cx = L.w / 2, cy = L.h / 2;
    var s = L.logo / SQUARE.size * 100;
    tr(ctrl, "ADBE Anchor Point").setValue([0, 0]);
    tr(ctrl, "ADBE Scale").setValue([s, s]);
    tr(ctrl, "ADBE Position").setValue([cx, cy]);

    // Carré vert arrondi.
    var sq = shapeLayer(cp, "Carre_vert", ctrl);
    var sqItems = group(sq.root, "Carre");
    var rect = sqItems.addProperty("ADBE Vector Shape - Rect");
    rect.property("ADBE Vector Rect Size").setValue([SQUARE.size, SQUARE.size]);
    rect.property("ADBE Vector Rect Roundness").setValue(SQUARE.radius);
    fill(sqItems, C.green);
    animate(tr(sq.layer, "ADBE Scale"), [[T.squareIn, [0, 0]], [T.squarePeak, [108, 108]], [T.squareEnd, [100, 100]]], ENTER);
    animate(tr(sq.layer, "ADBE Rotation"), [[T.squareIn, -18], [T.squareEnd, 0]], ENTER);

    // « M » : un contour qui se dessine, puis le remplissage.
    var mLayer = shapeLayer(cp, "M", ctrl);
    var mFill = group(mLayer.root, "Remplissage");
    path(mFill, M_POINTS, true);
    var f = fill(mFill, C.white);
    animate(f.property("ADBE Vector Fill Opacity"), [[T.fillIn, 0], [T.fillEnd, 100]]);
    var mLine = group(mLayer.root, "Contour");
    path(mLine, M_POINTS, true);
    var st = stroke(mLine, C.white, 14, false);
    animate(st.property("ADBE Vector Stroke Opacity"), [[T.outlineOut, 100], [T.outlineEnd, 0]]);
    var trim = mLine.addProperty("ADBE Vector Filter - Trim");
    animate(trim.property("ADBE Vector Trim End"), [[T.drawIn, 0], [T.drawEnd, 100]], SOFT);

    // Trait orange, étiré depuis le centre.
    var bar = shapeLayer(cp, "Trait_orange", ctrl);
    var barItems = group(bar.root, "Trait");
    path(barItems, [[BAR.x1, BAR.y], [BAR.x2, BAR.y]], false);
    stroke(barItems, C.orange, BAR.width, true);
    var bt = barItems.addProperty("ADBE Vector Filter - Trim");
    bt.property("ADBE Vector Trim Start").setValue(50);
    bt.property("ADBE Vector Trim End").setValue(50);
    animate(bt.property("ADBE Vector Trim Start"), [[T.barIn, 50], [T.barEnd, 0]]);
    animate(bt.property("ADBE Vector Trim End"), [[T.barIn, 50], [T.barEnd, 100]]);
    // Opacité nulle avant le départ : un trait de longueur nulle laisserait un point rond.
    animate(tr(bar.layer, "ADBE Opacity"), [[T.barIn, 0], [T.barIn + 0.05, 100]]);

    // Nom et slogan, puis mise en page finale.
    var row = L.mode === "row";
    var justify = row ? ParagraphJustification.LEFT_JUSTIFY : ParagraphJustification.CENTER_JUSTIFY;
    var nameL = textLayer(cp, "Mon Commerce", L.nameSize, C.ink, true, justify);
    nameL.name = "Nom";
    var tagL = textLayer(cp, "Ventes · Dettes · Stock", L.tagSize, C.grey, false, justify);
    tagL.name = "Slogan";

    var nr = measure(nameL, T.duration), gr = measure(tagL, T.duration);
    var lineGap = L.tagSize * 0.7;
    var blockH = nr.height + lineGap + gr.height;
    var end;
    if (row) {
      var textW = Math.max(nr.width, gr.width);
      var total = L.logo + L.gap + textW;
      var left = cx - total / 2;
      end = [left + L.logo / 2, cy];
      var tx = left + L.logo + L.gap;
      var top = cy - blockH / 2;
      tr(nameL, "ADBE Position").setValue([tx - nr.left, top - nr.top]);
      tr(tagL, "ADBE Position").setValue([tx - gr.left, top + nr.height + lineGap - gr.top]);
      revealByLetter(nameL, T.nameIn, T.nameEnd, [-30, 0]);
      revealByLetter(tagL, T.tagIn, T.tagEnd, [-20, 0]);
    } else {
      var totalH = L.logo + L.gap + blockH;
      var top2 = cy - totalH / 2;
      end = [cx, top2 + L.logo / 2];
      var ty = top2 + L.logo + L.gap;
      tr(nameL, "ADBE Position").setValue([cx, ty - nr.top]);
      tr(tagL, "ADBE Position").setValue([cx, ty + nr.height + lineGap - gr.top]);
      revealByLetter(nameL, T.nameIn, T.nameEnd, [0, 40]);
      revealByLetter(tagL, T.tagIn, T.tagEnd, [0, 24]);
    }
    animate(tr(ctrl, "ADBE Position"), [[T.moveIn, [cx, cy]], [T.moveEnd, end]]);

    // Repères pour le montage.
    cp.markerProperty.setValueAtTime(T.barEnd, new MarkerValue("Logo complet"));
    cp.markerProperty.setValueAtTime(T.tagEnd, new MarkerValue("Image finale"));
    return cp;
  }

  var dest = folder("06_Logo_Animation");
  var first = null;
  for (var i = 0; i < LAYOUTS.length; i++) {
    var c = build(LAYOUTS[i], dest);
    if (!first) first = c;
  }
  app.endUndoGroup();
  first.openInViewer();
  alert("Mon Commerce : 3 animations du logo créées dans « 06_Logo_Animation ».\n" +
        "Composition > Ajouter à la file d'attente de rendu pour exporter en MP4 (H.264).");
})();
