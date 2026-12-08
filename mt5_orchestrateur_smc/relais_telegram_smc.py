#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
=============================================================================
📱 RELAIS AUTOMATIQUE TELEGRAM POUR LE SCANNER SMC FTMO (VPS METATRADER 5)
=============================================================================
Responsabilités :
1. Détecte automatiquement le Chat ID dès que l'utilisateur envoie "/start"
   ou "salut" au bot Telegram (@fredy_smc_ftmo_bot).
2. Surveille le dossier `MQL5/Files/AlertesTelegram/` de MetaTrader 5.
3. Dès qu'une capture d'écran HD (`.png`) + sa fiche (`.txt`) sont générées
   par le Scanner SMC, envoie instantanément la photo + la fiche sur Telegram.
=============================================================================
"""

import os
import time
import json
import glob
import math
import shutil
import subprocess
import urllib.request
import urllib.parse
from PIL import Image, ImageDraw


# ==============================================================================
# 🎨 CONFIGURATION GRAPHIQUE TRADINGVIEW HD VIA QUICKCHART v4
# ==============================================================================

# Correspondance des périodes MT5 vers la durée d'une bougie en millisecondes
INTERVALLES_PERIODE_MS = {
    "M1": 60 * 1000,
    "M5": 5 * 60 * 1000,
    "M15": 15 * 60 * 1000,
    "M30": 30 * 60 * 1000,
    "H1": 3600 * 1000,
    "H4": 4 * 3600 * 1000,
    "D1": 24 * 3600 * 1000,
}


def formater_prix(valeur, nb_decimales=5):
    """
    Formate proprement un prix selon le nombre de décimales du symbole.

    Exemple :
    formater_prix(1.08542, 5) -> "1.08542"
    """
    dec = max(0, min(8, int(nb_decimales)))
    return f"{float(valeur):.{dec}f}"


def construire_bougies_quickchart(bougies, periode):
    """
    Convertit les bougies JSON MT5 en points {x, o, h, l, c} horodatés en millisecondes
    sur les 45 dernières bougies pour l'axe timeseries de Chart.js v4.

    Exemple :
    pts, t_min, t_max, step = construire_bougies_quickchart(cfg["bougies"], "H1")
    """
    extrait = list(bougies[-45:])
    intervalle_ms = INTERVALLES_PERIODE_MS.get(str(periode).upper(), 3600 * 1000)

    if not extrait:
        return [], 0, 0, intervalle_ms

    # Repli temporel propre si un ancien JSON n'avait pas le champ "time"
    maintenant_ms = int(time.time() * 1000)
    nb = len(extrait)
    points_ohlc = []

    for idx, b in enumerate(extrait):
        temps_sec = int(b.get("time", 0) or 0)
        if temps_sec > 0:
            ts_ms = temps_sec * 1000
        else:
            ts_ms = maintenant_ms - (nb - 1 - idx) * intervalle_ms

        points_ohlc.append({
            "x": ts_ms,
            "o": float(b.get("open", 0.0)),
            "h": float(b.get("high", 0.0)),
            "l": float(b.get("low", 0.0)),
            "c": float(b.get("close", 0.0)),
        })

    # Calculer l'espacement réel entre les deux dernières bougies
    if len(points_ohlc) >= 2:
        delta = points_ohlc[-1]["x"] - points_ohlc[-2]["x"]
        if delta > 0:
            intervalle_ms = delta

    return points_ohlc, points_ohlc[0]["x"], points_ohlc[-1]["x"], intervalle_ms


def generer_graphique_quickchart(fichier_sortie, cfg):
    """
    Génère le graphique HD TradingView Dark via POST https://quickchart.io/chart (Chart.js v4).
    Affiche : 45 bougies, boîtes de position R:R TP/SL, ligne d'entrée bleue,
    segment orange S/R liquidé et flèche discrète de liquidation sur le Doji.

    Exemple :
    ok = generer_graphique_quickchart("/tmp/test.png", cfg)
    """
    symbole = str(cfg.get("symbole", "EURUSD"))
    periode = str(cfg.get("periode", "H1"))
    direction = str(cfg.get("direction", "ACHAT")).upper()
    est_achat = "ACHAT" in direction
    digits = int(cfg.get("digits", 5) or 5)

    prix_entree = float(cfg.get("entree", 0.0))
    prix_sl = float(cfg.get("sl", 0.0))
    prix_tp = float(cfg.get("tp", 0.0))
    ratio_rr = float(cfg.get("ratio_rr", 0.0) or 0.0)
    if ratio_rr <= 0 and abs(prix_entree - prix_sl) > 0:
        ratio_rr = abs(prix_tp - prix_entree) / abs(prix_entree - prix_sl)

    niveau_liquide = float(cfg.get("niveau_liquide", 0.0) or 0.0)
    temps_debut_niveau = int(cfg.get("temps_debut_niveau", 0) or 0) * 1000
    temps_liquidation = int(cfg.get("temps_liquidation", 0) or 0) * 1000
    prix_meche = float(cfg.get("prix_meche_liquidation", prix_sl) or prix_sl)

    points_ohlc, premier_ts, dernier_ts, intervalle_ms = construire_bougies_quickchart(
        cfg.get("bougies", []), periode
    )
    if not points_ohlc:
        return False

    # 1️⃣ Boîte de position TradingView : couvre les 7 dernières bougies jusqu'à la dernière clôturée
    box_xmin = max(premier_ts, dernier_ts - (intervalle_ms * 6))
    box_xmax = dernier_ts

    # 2️⃣ Zones TP et SL selon le sens du trade
    if est_achat:
        tp_ymin, tp_ymax = prix_entree, prix_tp
        sl_ymin, sl_ymax = prix_sl, prix_entree
        label_direction = "LONG"
    else:
        tp_ymin, tp_ymax = prix_tp, prix_entree
        sl_ymin, sl_ymax = prix_entree, prix_sl
        label_direction = "SHORT"

    # 3️⃣ Positionnement exact de la flèche de liquidation dans la fenêtre des 45 bougies
    if temps_liquidation <= 0:
        t_sweep = max(premier_ts, dernier_ts - (intervalle_ms * 3))
    else:
        t_sweep = max(premier_ts, min(temps_liquidation, dernier_ts))

    distance_risk = abs(prix_entree - prix_sl)
    if distance_risk <= 0:
        distance_risk = max((points_ohlc[-1]["h"] - points_ohlc[-1]["l"]), 0.0005)

    y_fleche = (
        prix_meche - (distance_risk * 0.15)
        if est_achat
        else prix_meche + (distance_risk * 0.15)
    )

    # 4️⃣ Cadrage vertical englobant bougies, TP, SL, entrée, flèche et niveau S/R
    tous_les_prix = [prix_entree, prix_sl, prix_tp, y_fleche]
    if niveau_liquide > 0:
        tous_les_prix.append(niveau_liquide)
    for pt in points_ohlc:
        tous_les_prix.append(pt["l"])
        tous_les_prix.append(pt["h"])

    borne_basse = min(tous_les_prix)
    borne_haute = max(tous_les_prix)
    marge_vert = (borne_haute - borne_basse) * 0.08
    if marge_vert <= 0:
        marge_vert = 0.0005

    # 5️⃣ Annotations TradingView (Boîtes R:R + Flèche Liquidation + Segment S/R)
    annotations = {
        "zoneTp": {
            "type": "box",
            "yMin": tp_ymin,
            "yMax": tp_ymax,
            "xMin": box_xmin,
            "xMax": box_xmax,
            "backgroundColor": "rgba(8,153,129,0.28)",
            "borderColor": "#089981",
            "borderWidth": 2,
            "label": {
                "content": f"🎯 TP {formater_prix(prix_tp, digits)} (1:{ratio_rr:.2f})",
                "display": True,
                "position": {"x": "center", "y": "center"},
                "color": "#ffffff",
                "font": {"size": 11, "weight": "bold"},
            },
        },
        "zoneSl": {
            "type": "box",
            "yMin": sl_ymin,
            "yMax": sl_ymax,
            "xMin": box_xmin,
            "xMax": box_xmax,
            "backgroundColor": "rgba(242,54,69,0.28)",
            "borderColor": "#f23645",
            "borderWidth": 2,
            "label": {
                "content": f"🛡️ SL {formater_prix(prix_sl, digits)}",
                "display": True,
                "position": {"x": "center", "y": "center"},
                "color": "#ffffff",
                "font": {"size": 11, "weight": "bold"},
            },
        },
        "ligneEntree": {
            "type": "line",
            "yMin": prix_entree,
            "yMax": prix_entree,
            "xMin": box_xmin,
            "xMax": box_xmax,
            "borderColor": "#2962ff",
            "borderWidth": 2,
            "borderDash": [5, 5],
            "label": {
                "content": f"⚡ ENTREE : {formater_prix(prix_entree, digits)}",
                "display": True,
                "position": "start",
                "backgroundColor": "#2962ff",
                "color": "#ffffff",
                "font": {"size": 11, "weight": "bold"},
            },
        },
        "flecheLiquidation": {
            "type": "label",
            "xValue": t_sweep,
            "yValue": y_fleche,
            "content": "▲ LIQUIDATION" if est_achat else "▼ LIQUIDATION",
            "color": "#00e676" if est_achat else "#ff5252",
            "backgroundColor": "rgba(0, 230, 118, 0.2)" if est_achat else "rgba(255, 82, 82, 0.2)",
            "borderColor": "#00e676" if est_achat else "#ff5252",
            "borderWidth": 1,
            "borderRadius": 4,
            "font": {"size": 11, "weight": "bold"},
        },
    }

    # Segment S/R liquidé borné à la fenêtre des 45 bougies pour éviter un dézoom involontaire
    if niveau_liquide > 0:
        if temps_debut_niveau <= 0:
            t_niveau_debut = max(premier_ts, dernier_ts - (intervalle_ms * 25))
        else:
            t_niveau_debut = max(premier_ts, min(temps_debut_niveau, dernier_ts - intervalle_ms))

        annotations["segmentSupportResistance"] = {
            "type": "line",
            "yMin": niveau_liquide,
            "yMax": niveau_liquide,
            "xMin": t_niveau_debut,
            "xMax": dernier_ts,
            "borderColor": "#ff9800",
            "borderWidth": 2,
            "borderDash": [6, 4],
            "label": {
                "content": "⚡ SUPPORT LIQUIDÉ" if est_achat else "⚡ RÉSISTANCE LIQUIDÉE",
                "display": True,
                "position": "start",
                "backgroundColor": "#ff9800",
                "color": "#000000",
                "font": {"size": 10, "weight": "bold"},
            },
        }

    # 6️⃣ Corps complet envoyé en POST JSON à QuickChart v4
    payload = {
        "version": "4",
        "backgroundColor": "#131722",
        "width": 1100,
        "height": 600,
        "chart": {
            "type": "candlestick",
            "data": {
                "datasets": [{
                    "label": f"{symbole} {periode} • Position {label_direction} TradingView (VPS MT5)",
                    "data": points_ohlc,
                    "color": {"up": "#089981", "down": "#f23645", "unchanged": "#888888"},
                }]
            },
            "options": {
                "layout": {"padding": {"right": 24}},
                "scales": {
                    "x": {
                        "type": "timeseries",
                        "grid": {"color": "#1e222d"},
                        "ticks": {"color": "#d1d4dc", "maxRotation": 0},
                    },
                    "y": {
                        "grid": {"color": "#1e222d"},
                        "ticks": {"color": "#d1d4dc"},
                        "suggestedMin": borne_basse - marge_vert,
                        "suggestedMax": borne_haute + marge_vert,
                    },
                },
                "plugins": {
                    "legend": {
                        "labels": {"color": "#ffffff", "font": {"size": 14, "weight": "bold"}}
                    },
                    "annotation": {"annotations": annotations},
                },
            },
        },
    }

    try:
        donnees = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            "https://quickchart.io/chart",
            data=donnees,
            headers={
                "Content-Type": "application/json",
                "User-Agent": "SMC-MT5-Kamatera/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            image_bytes = resp.read()

        # Vérifier la signature PNG valide avant d'écrire sur disque
        if image_bytes.startswith(b"\x89PNG"):
            with open(fichier_sortie, "wb") as f_out:
                f_out.write(image_bytes)
            print(f"🎨 [QuickChart] Graphique TradingView HD généré : {os.path.basename(fichier_sortie)} ({len(image_bytes)} octets)")
            return True

        print(f"⚠️ [QuickChart] Réponse non-PNG reçue ({len(image_bytes)} octets)")
        return False
    except Exception as e:
        print(f"⚠️ [QuickChart] Échec appel HTTP ({e}), repli vers Pillow local...")
        return False


def generer_graphique_pillow_secours(fichier_sortie, cfg):
    """
    Solution de secours locale (Pillow) si QuickChart est momentanément indisponible.
    Dessine les bougies, les boîtes TP/SL translucides, le niveau S/R et le marqueur liquidation.
    """
    symbole = str(cfg.get("symbole", "SMC"))
    periode = str(cfg.get("periode", ""))
    direction = str(cfg.get("direction", "ACHAT")).upper()
    est_achat = "ACHAT" in direction
    digits = int(cfg.get("digits", 5) or 5)
    prix_entree = float(cfg.get("entree", 0.0))
    prix_sl = float(cfg.get("sl", 0.0))
    prix_tp = float(cfg.get("tp", 0.0))
    niveau_liquide = float(cfg.get("niveau_liquide", 0.0) or 0.0)
    bougies = list(cfg.get("bougies", []))[-45:]

    largeur = 1280
    hauteur = 720

    # Couleurs TradingView Dark
    COULEUR_FOND = (19, 23, 34)       # #131722
    COULEUR_GRILLE = (30, 34, 45)     # #1e222d
    COULEUR_HAUSSE = (8, 153, 129)    # #089981
    COULEUR_BAISSE = (242, 54, 69)    # #f23645
    COULEUR_ENTREE = (41, 98, 255)    # #2962ff
    COULEUR_ORANGE = (255, 152, 0)    # #ff9800
    COULEUR_TEXTE = (209, 212, 220)   # #d1d4dc
    COULEUR_BLANC = (255, 255, 255)

    img = Image.new("RGBA", (largeur, hauteur), COULEUR_FOND + (255,))
    overlay = Image.new("RGBA", (largeur, hauteur), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw_overlay = ImageDraw.Draw(overlay)

    marge_gauche = 40
    marge_droite = 135
    marge_haut = 60
    marge_bas = 50

    zone_largeur = largeur - marge_gauche - marge_droite
    zone_hauteur = hauteur - marge_haut - marge_bas

    tous_les_prix = [prix_entree, prix_sl, prix_tp]
    if niveau_liquide > 0:
        tous_les_prix.append(niveau_liquide)
    for b in bougies:
        tous_les_prix.append(float(b.get("high", 0.0)))
        tous_les_prix.append(float(b.get("low", 0.0)))

    prix_min = min(tous_les_prix)
    prix_max = max(tous_les_prix)
    delta_prix = max(prix_max - prix_min, 0.0001)
    prix_min -= delta_prix * 0.08
    prix_max += delta_prix * 0.08
    delta_prix = prix_max - prix_min

    def prix_vers_y(p):
        return int(marge_haut + (prix_max - p) / delta_prix * zone_hauteur)

    # Grille horizontale
    for i in range(5):
        y_grid = int(marge_haut + (i / 4.0) * zone_hauteur)
        draw.line([(marge_gauche, y_grid), (largeur - marge_droite, y_grid)], fill=COULEUR_GRILLE, width=1)
        p_val = prix_max - (i / 4.0) * delta_prix
        draw.text((largeur - marge_droite + 10, y_grid - 6), formater_prix(p_val, digits), fill=COULEUR_TEXTE)

    # Bougies japonaises pures
    nb_bougies = len(bougies)
    if nb_bougies > 0:
        largeur_colonne = zone_largeur / nb_bougies
        largeur_corps = max(4, int(largeur_colonne * 0.68))

        for i, b in enumerate(bougies):
            centre_x = int(marge_gauche + (i + 0.5) * largeur_colonne)
            y_open = prix_vers_y(float(b.get("open", 0.0)))
            y_close = prix_vers_y(float(b.get("close", 0.0)))
            y_high = prix_vers_y(float(b.get("high", 0.0)))
            y_low = prix_vers_y(float(b.get("low", 0.0)))

            est_haussiere = float(b.get("close", 0.0)) >= float(b.get("open", 0.0))
            couleur = COULEUR_HAUSSE if est_haussiere else COULEUR_BAISSE

            draw.line([(centre_x, y_high), (centre_x, y_low)], fill=couleur, width=1)

            y_haut_corps = min(y_open, y_close)
            y_bas_corps = max(y_open, y_close)
            if y_bas_corps == y_haut_corps:
                y_bas_corps += 1

            x1 = centre_x - (largeur_corps // 2)
            x2 = centre_x + (largeur_corps // 2)
            draw.rectangle([x1, y_haut_corps, x2, y_bas_corps], fill=couleur, outline=couleur)

        # Boîtes de position TP / SL sur les 7 dernières bougies
        box_x1 = int(marge_gauche + max(0, nb_bougies - 7) * largeur_colonne)
        box_x2 = int(largeur - marge_droite)
        y_ent = prix_vers_y(prix_entree)
        y_tp = prix_vers_y(prix_tp)
        y_sl = prix_vers_y(prix_sl)

        draw_overlay.rectangle(
            [box_x1, min(y_ent, y_tp), box_x2, max(y_ent, y_tp)],
            fill=COULEUR_HAUSSE + (75,),
            outline=COULEUR_HAUSSE + (255,),
            width=2,
        )
        draw_overlay.rectangle(
            [box_x1, min(y_ent, y_sl), box_x2, max(y_ent, y_sl)],
            fill=COULEUR_BAISSE + (75,),
            outline=COULEUR_BAISSE + (255,),
            width=2,
        )

    img = Image.alpha_composite(img, overlay).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Lignes des niveaux Entrée, SL, TP et S/R liquidé
    def tracer_niveau(prix, couleur, texte):
        y = prix_vers_y(prix)
        if marge_haut <= y <= (hauteur - marge_bas):
            for x in range(marge_gauche, largeur - marge_droite, 10):
                draw.line([(x, y), (min(x + 5, largeur - marge_droite), y)], fill=couleur, width=2)
            draw.rectangle([largeur - marge_droite + 2, y - 9, largeur - 4, y + 9], fill=couleur)
            draw.text((largeur - marge_droite + 6, y - 6), f"{texte} {formater_prix(prix, digits)}", fill=COULEUR_BLANC)

    if niveau_liquide > 0:
        tracer_niveau(niveau_liquide, COULEUR_ORANGE, "S/R")
    tracer_niveau(prix_entree, COULEUR_ENTREE, "ENTREE")
    tracer_niveau(prix_sl, COULEUR_BAISSE, "SL")
    tracer_niveau(prix_tp, COULEUR_HAUSSE, "TP")

    sens_txt = "ACHAT (Spring)" if est_achat else "VENTE (UTAD)"
    draw.text((marge_gauche, 18), f"{symbole} • {periode} • TradingView Style SMC (VPS MT5)", fill=COULEUR_BLANC)
    draw.text((marge_gauche + 420, 18), f"Signal : {sens_txt}", fill=COULEUR_HAUSSE if est_achat else COULEUR_BAISSE)

    img.save(fichier_sortie, "PNG")


def generer_graphique_tradingview(fichier_sortie, cfg):
    """
    Point d'entrée graphique : essaie d'abord QuickChart v4 (rendu TradingView HD identique à cTrader),
    puis bascule sur Pillow local en cas de coupure réseau ponctuelle.
    """
    if generer_graphique_quickchart(fichier_sortie, cfg):
        return True
    generer_graphique_pillow_secours(fichier_sortie, cfg)
    return os.path.exists(fichier_sortie)

TOKEN_TELEGRAM = "9013814792:AAEfxmqtIBkPNYowfjWN6vHx9H3urrhdoLY"
FICHIER_CHAT_IDS = "/root/.smc_telegram_chat_ids.json"
DOSSIERS_SURVEILLES = [
    "/root/.wine/drive_c/Program Files/MetaTrader 5/MQL5/Files/AlertesTelegram",
    "/root/.mt5/drive_c/Program Files/MetaTrader 5/MQL5/Files/AlertesTelegram",
]


def charger_chat_ids():
    """Charge la liste des Chat IDs enregistrés depuis le disque."""
    if os.path.exists(FICHIER_CHAT_IDS):
        try:
            with open(FICHIER_CHAT_IDS, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    return data
        except Exception as e:
            print(f"❌ [Telegram] Erreur lecture Chat IDs: {e}")
    return []


def sauvegarder_chat_ids(liste_ids):
    """Sauvegarde la liste des Chat IDs sur le disque."""
    try:
        with open(FICHIER_CHAT_IDS, "w", encoding="utf-8") as f:
            json.dump(liste_ids, f)
    except Exception as e:
        print(f"❌ [Telegram] Erreur sauvegarde Chat IDs: {e}")


def envoyer_message_texte(chat_id, texte):
    """Envoie un message texte simple sur Telegram."""
    try:
        url = f"https://api.telegram.org/bot{TOKEN_TELEGRAM}/sendMessage"
        payload = urllib.parse.urlencode({"chat_id": str(chat_id), "text": texte}).encode("utf-8")
        req = urllib.request.Request(url, data=payload)
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status == 200
    except Exception as e:
        print(f"❌ [Telegram] Erreur envoi message: {e}")
        return False


def envoyer_photo_telegram(chat_id, chemin_png, legende):
    """Envoie une capture d'écran HD (.png) accompagnée de sa légende via curl."""
    try:
        url = f"https://api.telegram.org/bot{TOKEN_TELEGRAM}/sendPhoto"
        cmd = [
            "curl", "-s", "-X", "POST", url,
            "-F", f"chat_id={chat_id}",
            "-F", f"photo=@{chemin_png}",
            "-F", f"caption={legende[:1020]}"
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        ok = '"ok":true' in res.stdout
        if ok:
            print(f"✅ [Telegram] Capture HD envoyée avec succès à {chat_id} : {os.path.basename(chemin_png)}")
        else:
            print(f"⚠️ [Telegram] Réponse API sendPhoto: {res.stdout}")
        return ok
    except Exception as e:
        print(f"❌ [Telegram] Erreur envoi photo: {e}")
        return False


def verifier_nouveaux_messages_bot(dernier_update_id, chat_ids):
    """Vérifie si l'utilisateur a écrit au bot pour enregistrer son Chat ID automatiquement."""
    try:
        url = f"https://api.telegram.org/bot{TOKEN_TELEGRAM}/getUpdates?offset={dernier_update_id + 1}&timeout=1"
        with urllib.request.urlopen(url, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        if not data.get("ok"):
            return dernier_update_id

        for upd in data.get("result", []):
            uid = upd.get("update_id", 0)
            if uid > dernier_update_id:
                dernier_update_id = uid

            msg = upd.get("message") or upd.get("edited_message") or {}
            chat = msg.get("chat") or {}
            cid = chat.get("id")
            texte = (msg.get("text") or "").strip()
            prenom = chat.get("first_name") or "Trader"

            if cid and cid not in chat_ids:
                chat_ids.append(cid)
                sauvegarder_chat_ids(chat_ids)
                print(f"🎉 [Telegram] Nouveau Chat ID enregistré : {cid} ({prenom})")
                bienvenue = (
                    f"✅ Salut {prenom} ! Ton Scanner SMC FTMO (VPS 185.247.118.35) est maintenant relié à ton Telegram (Chat ID : {cid}).\n\n"
                    f"📸 Dès qu'un setup valide ses 3 bougies de confirmation sur MT5 (ou si tu cliques sur le bouton [📸 Test Telegram] sur ton graphique MT5), "
                    f"tu recevras directement ici la capture d'écran HD du graphique avec tout le tracé (Doji, S/R Shved, Collines ⛰️, ZigZag Dynamique, SL et TP) !"
                )
                envoyer_message_texte(cid, bienvenue)
            elif cid and texte.lower() in ("/start", "/status", "salut", "test"):
                envoyer_message_texte(
                    cid,
                    f"📡 Le Relais Telegram SMC FTMO est actif sur ton VPS (Chat ID : {cid}).\n"
                    f"💡 Clique sur le bouton [📸 Test Telegram] en haut à droite du tableau sur ton graphique MT5 pour recevoir une capture d'écran HD immédiatement !"
                )

    except Exception as e:
        pass

    return dernier_update_id


def scanner_captures_mt5(chat_ids):
    """Parcourt le dossier AlertesTelegram de MT5 et envoie toute nouvelle capture HD (.png + .txt)."""
    if not chat_ids:
        return

    for dossier in DOSSIERS_SURVEILLES:
        if not os.path.isdir(dossier):
            continue

        fichiers_txt = sorted(glob.glob(os.path.join(dossier, "*.txt")))
        for chemin_txt in fichiers_txt:
            base = chemin_txt[:-4]
            chemin_png = base + ".png"
            chemin_json = base + ".json"

            # Attendre jusqu'à 1.5s que MT5 ait fini d'écrire sa capture native ChartScreenShot (.png)
            for _ in range(8):
                if os.path.exists(chemin_png) and os.path.getsize(chemin_png) > 1000:
                    break
                time.sleep(0.2)

            # Priorité absolue à la capture directe du graphique MT5 ; repli sur QuickChart uniquement si le PNG est absent
            if (not os.path.exists(chemin_png) or os.path.getsize(chemin_png) <= 1000) and os.path.exists(chemin_json):
                try:
                    with open(chemin_json, "r", encoding="utf-8") as jf:
                        cfg = json.load(jf)
                    generer_graphique_tradingview(chemin_png, cfg)
                except Exception as ej:
                    print(f"⚠️ [Telegram] Erreur génération TradingView de secours: {ej}")

            try:
                with open(chemin_txt, "r", encoding="utf-8", errors="replace") as f:
                    legende = f.read().strip()
            except Exception:
                legende = "🚨 Nouveau Setup SMC détecté sur MetaTrader 5"

            envoye_au_moins_un = False
            for cid in chat_ids:
                if os.path.exists(chemin_png) and os.path.getsize(chemin_png) > 500:
                    try:
                        shutil.copy2(chemin_png, "/tmp/dernier_screenshot_mt5.png")
                    except Exception:
                        pass
                    if envoyer_photo_telegram(cid, chemin_png, legende):
                        envoye_au_moins_un = True
                else:
                    if envoyer_message_texte(cid, legende):
                        envoye_au_moins_un = True

            if envoye_au_moins_un:
                try:
                    os.remove(chemin_txt)
                    if os.path.exists(chemin_png):
                        os.remove(chemin_png)
                    if os.path.exists(chemin_json):
                        os.remove(chemin_json)
                except Exception as e:
                    print(f"⚠️ [Telegram] Erreur nettoyage fichier: {e}")


def boucle_principale():
    print("🚀 [Telegram SMC] Démarrage du service de relais Telegram + Capture HD...")
    for d in DOSSIERS_SURVEILLES:
        try:
            os.makedirs(d, exist_ok=True)
        except Exception:
            pass

    chat_ids = charger_chat_ids()
    dernier_update_id = 0
    print(f"📋 [Telegram SMC] Chat IDs connus au démarrage : {chat_ids}")

    while True:
        dernier_update_id = verifier_nouveaux_messages_bot(dernier_update_id, chat_ids)
        scanner_captures_mt5(chat_ids)
        time.sleep(1.5)


if __name__ == "__main__":
    boucle_principale()

