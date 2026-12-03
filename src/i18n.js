// -----------------------------------------------------------------------------
// Texts shown to the user (status, buttons, scene errors), English and
// French. None of them ever holds the API key, the username, a whole phone
// number or what ClickSend answered word for word (only its application code,
// e.g. INVALID_RECIPIENT, which is a fixed word of its documentation).
// -----------------------------------------------------------------------------

const two = (n) => String(n).padStart(2, '0');

/** "14:05 UTC": the module serves every country, so the status names UTC. */
export function utcTime(t) {
  const d = new Date(t);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

export const T = {
  status: {
    no_username: {
      en: 'Type the ClickSend username in the configuration.',
      fr: "Saisissez le nom d'utilisateur ClickSend dans la configuration.",
    },
    bad_username: {
      en: 'The username holds a space, a colon or a control character: copy it again from the ClickSend dashboard.',
      fr: "Le nom d'utilisateur contient une espace, un deux-points ou un caractère de contrôle : copiez-le à nouveau depuis le tableau de bord ClickSend.",
    },
    no_key: {
      en: 'Type the ClickSend API key in the configuration.',
      fr: "Saisissez la clé d'API ClickSend dans la configuration.",
    },
    bad_key: {
      en: 'The API key holds characters ClickSend keys never have (spaces, accents): copy it again.',
      fr: "La clé d'API contient des caractères qu'une clé ClickSend n'a jamais (espaces, accents) : copiez-la à nouveau.",
    },
    bad_sender: {
      en: 'The sender must be 3 to 11 letters or digits (at least one letter), or a number starting with +: nothing is sent until it is fixed.',
      fr: "L'émetteur doit faire 3 à 11 lettres ou chiffres (dont au moins une lettre), ou être un numéro commençant par + : rien n'est envoyé tant qu'il n'est pas corrigé.",
    },
    no_recipients: {
      en: 'Type the allowed numbers in the configuration: messages go only to them.',
      fr: 'Saisissez les numéros autorisés dans la configuration : les messages ne partent que vers eux.',
    },
    bad_recipients: {
      en: 'The allowed numbers do not read (international format with + or 00, 10 at most): nothing is sent until they are fixed.',
      fr: "Les numéros autorisés sont illisibles (format international avec + ou 00, 10 au plus) : rien n'est envoyé tant qu'ils ne sont pas corrigés.",
    },
    config_unread: (seconds) => ({
      en: `The configuration could not be read from Gladys: new try in ${seconds} s.`,
      fr: `La configuration n'a pas pu être lue depuis Gladys : nouvel essai dans ${seconds} s.`,
    }),
    refused: {
      en: 'ClickSend refused the username or the API key at the last send (401): no scene uses them any more. Type other ones, or check them with "Send a test SMS" or "Check the account".',
      fr: "ClickSend a refusé le nom d'utilisateur ou la clé d'API au dernier envoi (401) : plus aucune scène ne les utilise. Saisissez-en d'autres, ou vérifiez-les avec « Envoyer un SMS de test » ou « Vérifier le compte ».",
    },
    paused: (time, why) => ({
      en: `ClickSend ${why === 'rate_limited' ? 'asked to slow down (429)' : 'is failing (5xx)'}: nothing is sent before ${time}.`,
      fr: `ClickSend ${why === 'rate_limited' ? 'a demandé de ralentir (429)' : 'est en panne (5xx)'} : rien n'est envoyé avant ${time}.`,
    }),
    credit: {
      en: 'ClickSend answered INSUFFICIENT_CREDIT at the last send: top up your ClickSend account.',
      fr: 'ClickSend a répondu INSUFFICIENT_CREDIT au dernier envoi : rechargez votre compte ClickSend.',
    },
    forbidden: {
      en: 'ClickSend refused the rights of the account at the last send (403): check the account in the ClickSend dashboard.',
      fr: 'ClickSend a refusé les droits du compte au dernier envoi (403) : vérifiez le compte dans le tableau de bord ClickSend.',
    },
    sender: {
      en: 'ClickSend refused the sender at the last send (INVALID_SENDER_ID): check it in the ClickSend dashboard, or leave the field empty.',
      fr: "ClickSend a refusé l'émetteur au dernier envoi (INVALID_SENDER_ID) : vérifiez-le dans le tableau de bord ClickSend, ou laissez le champ vide.",
    },
    account: {
      en: 'ClickSend says the account is not activated (ACCOUNT_NOT_ACTIVATED): finish its activation on clicksend.com.',
      fr: "ClickSend dit que le compte n'est pas activé (ACCOUNT_NOT_ACTIVATED) : terminez son activation sur clicksend.com.",
    },
    ready: (cap, calls) => ({
      en: `Ready: messages leave only from a scene action or the test button, to the allowed numbers, ${cap} SMS per 24 hours at most${calls ? `, ${calls} calls per 24 hours at most` : ', calls turned off'}.`,
      fr: `Prêt : un message ne part que d'une action de scène ou du bouton de test, vers les numéros autorisés, ${cap} SMS par 24 heures au plus${calls ? `, ${calls} appels par 24 heures au plus` : ', appels désactivés'}.`,
    }),
    data_unwritable: {
      en: ' /data could not be written: until it is, 2 SMS per 24 hours at most leave, and no call.',
      fr: " /data n'a pas pu être écrit : tant qu'il ne l'est pas, 2 SMS par 24 heures au plus partent, et aucun appel.",
    },
    data_unreadable: {
      en: ' /data is unreadable: until it is read, 2 SMS per 24 hours at most leave, and no call.',
      fr: " /data est illisible : tant qu'il n'est pas lu, 2 SMS par 24 heures au plus partent, et aucun appel.",
    },
  },

  // Why a message did not leave, or may have left.
  reason: {
    no_username: { en: 'no username', fr: "pas de nom d'utilisateur" },
    bad_username: { en: 'the username does not read', fr: "le nom d'utilisateur est illisible" },
    no_key: { en: 'no API key', fr: "pas de clé d'API" },
    bad_key: { en: 'the API key does not read', fr: "la clé d'API est illisible" },
    bad_sender: { en: 'the sender does not read', fr: "l'émetteur est illisible" },
    data_pending: { en: '/data is not read yet', fr: "/data n'est pas encore lu" },
    data_unsafe: {
      en: '/data is unreadable or could not be written: 2 SMS per 24 hours at most, no call',
      fr: "/data est illisible ou n'a pas pu être écrit : 2 SMS par 24 heures au plus, aucun appel",
    },
    config_unread: {
      en: 'the configuration is not read yet',
      fr: "la configuration n'est pas encore lue",
    },
    no_recipients: {
      en: 'no allowed number in the configuration',
      fr: 'aucun numéro autorisé dans la configuration',
    },
    bad_recipients: {
      en: 'the allowed numbers of the configuration do not read',
      fr: 'les numéros autorisés de la configuration sont illisibles',
    },
    bad_number: {
      en: 'a number does not read (international format with + or 00)',
      fr: 'un numéro est illisible (format international avec + ou 00)',
    },
    national: {
      en: 'a number is written without its country code (start it with + or 00)',
      fr: 'un numéro est écrit sans son indicatif de pays (commencez-le par + ou 00)',
    },
    not_listed: {
      en: 'a number is not among the allowed numbers of the configuration',
      fr: "un numéro n'est pas parmi les numéros autorisés de la configuration",
    },
    empty_text: { en: 'the text is empty', fr: 'le texte est vide' },
    queue_full: {
      en: 'too many messages waiting for their turn',
      fr: 'trop de messages attendent leur tour',
    },
    voice_off: {
      en: 'calls are turned off in the configuration',
      fr: 'les appels sont désactivés dans la configuration',
    },
    time: { en: 'no time left for the request', fr: 'plus le temps de faire la requête' },
    stopped: { en: 'the integration stopped', fr: "l'intégration s'est arrêtée" },
    paused: { en: 'ClickSend asked for a pause', fr: 'ClickSend a demandé une pause' },
    cap: {
      en: 'the cap of SMS per 24 hours is reached',
      fr: 'le plafond de SMS par 24 heures est atteint',
    },
    call_cap: {
      en: 'the cap of calls per 24 hours is reached',
      fr: "le plafond d'appels par 24 heures est atteint",
    },
    refused: {
      en: 'the username or the API key was refused (401)',
      fr: "le nom d'utilisateur ou la clé d'API a été refusé (401)",
    },
    credit: {
      en: 'credit used up (INSUFFICIENT_CREDIT)',
      fr: 'crédit épuisé (INSUFFICIENT_CREDIT)',
    },
    forbidden: { en: 'account rights refused (403)', fr: 'droits du compte refusés (403)' },
    invalid: { en: 'refused by ClickSend (400)', fr: 'refusé par ClickSend (400)' },
    recipient: {
      en: 'number refused by ClickSend (INVALID_RECIPIENT)',
      fr: 'numéro refusé par ClickSend (INVALID_RECIPIENT)',
    },
    country: {
      en: 'country not enabled on the account (COUNTRY_NOT_ENABLED)',
      fr: 'pays non activé sur le compte (COUNTRY_NOT_ENABLED)',
    },
    throttled: {
      en: 'the same text was just sent to this number (THROTTLED)',
      fr: 'le même texte vient de partir vers ce numéro (THROTTLED)',
    },
    sender: { en: 'sender refused (INVALID_SENDER_ID)', fr: 'émetteur refusé (INVALID_SENDER_ID)' },
    account: {
      en: 'account not activated (ACCOUNT_NOT_ACTIVATED)',
      fr: 'compte non activé (ACCOUNT_NOT_ACTIVATED)',
    },
    rate_limited: {
      en: 'ClickSend asked to slow down (429)',
      fr: 'ClickSend a demandé de ralentir (429)',
    },
    server: { en: 'ClickSend failed (5xx)', fr: 'ClickSend en panne (5xx)' },
    timeout: { en: 'ClickSend did not answer in time', fr: "ClickSend n'a pas répondu à temps" },
    network: { en: 'network error', fr: 'erreur réseau' },
    redirect: { en: 'unexpected redirect', fr: 'redirection inattendue' },
    http: { en: 'unexpected answer', fr: 'réponse inattendue' },
    too_large: { en: 'answer too large', fr: 'réponse trop grande' },
    unreadable: { en: 'answer that does not read', fr: 'réponse illisible' },
    unknown_status: { en: 'unknown message status', fr: 'état de message inconnu' },
  },

  /** The summary of a send, for the scene log and the test button. */
  summary({ accepted, uncertain, notSent, reasons, truncated, voice = false }) {
    const why = (lang) => [...reasons].map((r) => T.reason[r]?.[lang] ?? r).join(', ');
    const parts = { en: [], fr: [] };
    const what = voice ? { en: 'call(s)', fr: 'appel(s)' } : { en: 'SMS', fr: 'SMS' };
    if (accepted) {
      parts.en.push(`${accepted} ${what.en} accepted by ClickSend`);
      parts.fr.push(`${accepted} ${what.fr} accepté(s) par ClickSend`);
    }
    if (uncertain) {
      parts.en.push(
        `${uncertain} sent without confirmation (may have left: not tried again, to avoid a second paid message)`,
      );
      parts.fr.push(
        `${uncertain} envoyé(s) sans confirmation (a pu partir : pas de nouvel essai, pour éviter un second message payant)`,
      );
    }
    if (notSent) {
      parts.en.push(`${notSent} not sent`);
      parts.fr.push(`${notSent} non envoyé(s)`);
    }
    let en = parts.en.join('; ');
    let fr = parts.fr.join(' ; ');
    if (reasons.size) {
      en += ` (${why('en')})`;
      fr += ` (${why('fr')})`;
    }
    if (truncated) {
      en += '. The text was cut to the maximum number of parts per message.';
      fr += '. Le texte a été coupé au nombre maximal de parties par message.';
    }
    return { en: `${en}.`.replace('..', '.'), fr: `${fr}.`.replace('..', '.') };
  },

  check: {
    ok: (balance) => ({
      en: `ClickSend accepted the username and the key.${balance ? ` Balance: ${balance}.` : ''}`,
      fr: `ClickSend a accepté le nom d'utilisateur et la clé.${balance ? ` Solde : ${balance}.` : ''}`,
    }),
    refused: {
      en: 'The ClickSend account API refused the username or the key (401). This alone does not block sending: the "Send a test SMS" button tells whether they can send.',
      fr: "L'API de compte ClickSend a refusé le nom d'utilisateur ou la clé (401). Cela seul ne bloque pas l'envoi : le bouton « Envoyer un SMS de test » dit s'ils peuvent envoyer.",
    },
    refused_blocked: {
      en: 'The ClickSend account API refused the username or the key (401), and ClickSend had already refused them for sending: scenes still do not use them. Type other ones, or check them with "Send a test SMS".',
      fr: "L'API de compte ClickSend a refusé le nom d'utilisateur ou la clé (401), et ClickSend les avait déjà refusés à l'envoi : les scènes ne les utilisent toujours pas. Saisissez-en d'autres, ou vérifiez-les avec « Envoyer un SMS de test ».",
    },
    no_balance: {
      en: 'ClickSend accepted the username and the key; the account does not allow reading the balance (403).',
      fr: "ClickSend a accepté le nom d'utilisateur et la clé ; le compte ne permet pas de lire le solde (403).",
    },
  },

  testText: 'Gladys: test SMS from the ClickSend integration.',
};

/** An Error for a scene log: English first, then French. */
export function sceneError(message) {
  return new Error(`${message.en} | ${message.fr}`);
}

/** A reason alone, as a two-language message. */
export function reasonMessage(code, prefix = { en: 'Nothing sent', fr: 'Rien envoyé' }) {
  const r = T.reason[code] ?? { en: code, fr: code };
  return { en: `${prefix.en}: ${r.en}.`, fr: `${prefix.fr} : ${r.fr}.` };
}
