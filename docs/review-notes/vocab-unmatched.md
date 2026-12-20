# Vocab entries that never match line text

Total: 185 entries across 20 lessons.
Notes for the teacher. Generated read-only from `content/lessons/*.json`; nothing in `content/` was changed.

Rule used (same as `tools/validate_content.py`): a vocab entry matches when its `hi` is a substring of the Hindi text of some line in that lesson. These entries match no line, so tap-to-gloss cannot highlight them. 'Scene' is the scene whose line text shares the most characters with the entry (a hint only; blank if none). 'Why' is a heuristic guess for the teacher to confirm; the fix, if any, is a wording decision for the teacher.

Heuristic labels: `inflected` = a line contains a word sharing a stem (first 2+ letters) with the entry; `multi-word phrase` = entry has spaces and its words appear separately or in different order/forms; `absent` = no related word found in the lesson's lines.

## d01 (8)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| आगमन | arrival |  | absent: no related word found in any line |
| प्रस्थान | departure |  | absent: no related word found in any line |
| वीज़ा | visa |  | absent: no related word found in any line |
| बैगेज बेल्ट | baggage belt | d01s4 | multi-word phrase: parts appear separately or in a different form/order |
| कस्टम | customs |  | absent: no related word found in any line |
| टैक्सी | taxi | d01s4 | inflected or respelled: a line has a related form |
| प्रीपेड | prepaid |  | absent: no related word found in any line |
| सूचना काउंटर | information counter | d01s1 | multi-word phrase: parts appear separately or in a different form/order |

## d02 (6)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| आगमन | arrival | d02s5 | inflected or respelled: a line has a related form |
| सुरक्षा जाँच | security check | d02s1 | multi-word phrase with inflected or reordered parts |
| प्रस्थान द्वार/गेट | boarding gate | d02s1 | multi-word phrase: parts appear separately or in a different form/order |
| अतिरिक्त सामान | excess baggage | d02s4 | multi-word phrase: parts appear separately or in a different form/order |
| समय पर | on time | d02s4 | multi-word phrase: parts appear separately or in a different form/order |
| चिकित्सा सहायता | medical assistance | d02s10 | multi-word phrase: parts appear separately or in a different form/order |

## d03 (11)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| रेलवे स्टेशन | railway station | d03s10 | multi-word phrase: parts appear separately or in a different form/order |
| टिकट खिड़की | ticket counter | d03s1 | multi-word phrase: parts appear separately or in a different form/order |
| प्रतीक्षा सूची | waiting list | d03s8 | multi-word phrase with inflected or reordered parts |
| पुष्टि टिकट | confirmed ticket | d03s1 | multi-word phrase: parts appear separately or in a different form/order |
| सामान्य श्रेणी | general class | d03s1 | multi-word phrase: parts appear separately or in a different form/order |
| एसी श्रेणी | AC class | d03s1 | multi-word phrase: parts appear separately or in a different form/order |
| समय-सारिणी | timetable | d03s4 | multi-word phrase: parts appear separately or in a different form/order |
| कुली/पोर्टर | porter | d03s2 | multi-word phrase with inflected or reordered parts |
| गंतव्य | destination |  | absent: no related word found in any line |
| प्रस्थान | departure |  | absent: no related word found in any line |
| आगमन | arrival |  | absent: no related word found in any line |

## d04 (12)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| टिकट काउंटर | ticket counter | d04s1 | multi-word phrase: parts appear separately or in a different form/order |
| एक तरफ़ का टिकट | one-way ticket | d04s1 | multi-word phrase: parts appear separately or in a different form/order |
| आने-जाने का टिकट | round-trip ticket | d04s1 | multi-word phrase: parts appear separately or in a different form/order |
| वातानुकूलित/एसी बस | air-conditioned (AC) bus | d04s1 | multi-word phrase: parts appear separately or in a different form/order |
| परिचालक/कंडक्टर | conductor | d04s2 | multi-word phrase with inflected or reordered parts |
| चालक | driver | d04s1 | inflected or respelled: a line has a related form |
| अतिरिक्त सामान | extra luggage | d04s5 | multi-word phrase: parts appear separately or in a different form/order |
| प्रस्थान | departure |  | absent: no related word found in any line |
| आगमन | arrival | d04s6 | inflected or respelled: a line has a related form |
| गंतव्य | destination |  | absent: no related word found in any line |
| समय-सारिणी | timetable | d04s1 | multi-word phrase: parts appear separately or in a different form/order |
| बस स्टॉप | bus stop | d04s1 | multi-word phrase: parts appear separately or in a different form/order |

## d05 (16)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| सुरक्षा जाँच | security check | d05s12 | multi-word phrase: parts appear separately or in a different form/order |
| सुरक्षा कर्मी | security officer | d05s3 | multi-word phrase: parts appear separately or in a different form/order |
| प्रवेश द्वार | entry gate | d05s3 | multi-word phrase: parts appear separately or in a different form/order |
| लाइन बदलना | change lines, transfer | d05s4 | multi-word phrase: parts appear separately or in a different form/order |
| अगला स्टेशन | next station | d05s6 | multi-word phrase: parts appear separately or in a different form/order |
| सहयात्री | co-passenger |  | absent: no related word found in any line |
| वरिष्ठ नागरिक | senior citizen |  | absent: no related word found in any line |
| सूचना पट्ट | information display board | d05s11 | multi-word phrase: parts appear separately or in a different form/order |
| यात्री | passenger | d05s1 | inflected or respelled: a line has a related form |
| कर्मचारी | staff | d05s2 | inflected or respelled: a line has a related form |
| सामान | luggage | d05s13 | inflected or respelled: a line has a related form |
| उपलब्धता | availability |  | absent: no related word found in any line |
| मार्ग | route |  | absent: no related word found in any line |
| उतरना | to get off | d05s6 | inflected or respelled: a line has a related form |
| चढ़ना | to board |  | absent: no related word found in any line |
| बाहर निकलना | to exit | d05s12 | multi-word phrase: parts appear separately or in a different form/order |

## d06 (9)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| रिसेप्शनिस्ट | receptionist |  | absent: no related word found in any line |
| अतिथि | guest | d06s5 | inflected or respelled: a line has a related form |
| दो लोगों का कमरा | double room | d06s1 | multi-word phrase: parts appear separately or in a different form/order |
| ठहरना | to stay | d06s1 | inflected or respelled: a line has a related form |
| ऑनलाइन आरक्षण | online reservation | d06s2 | multi-word phrase: parts appear separately or in a different form/order |
| पुष्टि | confirmation |  | absent: no related word found in any line |
| वातानुकूलन/एयर कंडीशनर | air conditioner | d06s6 | multi-word phrase: parts appear separately or in a different form/order |
| रूम सर्विस | room service |  | absent: no related word found in any line |
| आपका स्वागत है | you're welcome | d06s1 | multi-word phrase: parts appear separately or in a different form/order |

## d07 (5)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| रेस्तराँ | restaurant |  | absent: no related word found in any line |
| वेटर | waiter | d07s2 | inflected or respelled: a line has a related form |
| ग्राहक | customer |  | absent: no related word found in any line |
| तंदूरी रोटी | tandoori bread | d07s4 | multi-word phrase: parts appear separately or in a different form/order |
| पैक करना | to pack, take away | d07s9 | multi-word phrase: parts appear separately or in a different form/order |

## d08 (11)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| टैक्सी | taxi |  | absent: no related word found in any line |
| ऑटो-रिक्शा | auto-rickshaw |  | absent: no related word found in any line |
| चालक | driver |  | absent: no related word found in any line |
| यात्री | passenger |  | absent: no related word found in any line |
| मुख्य सड़क | main road | d08s1 | multi-word phrase with inflected or reordered parts |
| गंतव्य | destination |  | absent: no related word found in any line |
| नकद | cash |  | absent: no related word found in any line |
| रुकना | to stop | d08s8 | inflected or respelled: a line has a related form |
| इंतज़ार करना | to wait | d08s8 | multi-word phrase: parts appear separately or in a different form/order |
| सामान | luggage |  | absent: no related word found in any line |
| शुभ यात्रा | have a pleasant journey |  | absent: no related word found in any line |

## d09 (4)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| पारंपरिक वस्त्र | traditional clothing | d09s3 | multi-word phrase: parts appear separately or in a different form/order |
| निश्चित मूल्य | fixed price |  | absent: no related word found in any line |
| मोलभाव | bargaining |  | absent: no related word found in any line |
| पैक करना | to pack | d09s4 | multi-word phrase: parts appear separately or in a different form/order |

## d10 (4)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| नर्स | nurse |  | absent: no related word found in any line |
| फार्मेसी/दवा की दुकान | pharmacy | d10s3 | multi-word phrase: parts appear separately or in a different form/order |
| पर्चा/नुस्खा | prescription | d10s4 | multi-word phrase: parts appear separately or in a different form/order |
| पेट दर्द | stomach ache | d10s3 | multi-word phrase: parts appear separately or in a different form/order |

## d11 (2)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| पूछताछ | inquiry, asking |  | absent: no related word found in any line |
| संभावना | possibility |  | absent: no related word found in any line |

## d12 (12)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| कृपया मेरी सहायता कीजिए। | Please help me. | d12s2 | multi-word phrase: parts appear separately or in a different form/order |
| पुलिस को बुलाइए। | Please call the police. | d12s18 | multi-word phrase: parts appear separately or in a different form/order |
| एम्बुलेंस बुलाइए। | Please call an ambulance. | d12s15 | multi-word phrase: parts appear separately or in a different form/order |
| मेरा मोबाइल चोरी हो गया है। | My mobile phone has been stolen. | d12s5 | multi-word phrase: parts appear separately or in a different form/order |
| मेरा सामान चोरी हो गया है। | My belongings have been stolen. | d12s10 | multi-word phrase: parts appear separately or in a different form/order |
| यहाँ दुर्घटना हुई है। | There has been an accident here. | d12s1 | multi-word phrase: parts appear separately or in a different form/order |
| कोई घायल है। | Someone is injured. | d12s18 | multi-word phrase: parts appear separately or in a different form/order |
| मुझे डॉक्टर की आवश्यकता है। | I need a doctor. | d12s1 | multi-word phrase: parts appear separately or in a different form/order |
| मुझे पुलिस थाने जाना है। | I need to go to the police station. | d12s17 | multi-word phrase: parts appear separately or in a different form/order |
| कृपया जल्दी कीजिए। | Please hurry. | d12s2 | multi-word phrase: parts appear separately or in a different form/order |
| कृपया धीरे बोलिए। | Please speak slowly. | d12s2 | multi-word phrase: parts appear separately or in a different form/order |
| मुझे समझ नहीं आ रहा है। | I don't understand. | d12s1 | multi-word phrase: parts appear separately or in a different form/order |

## d13 (11)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| स्थानीय व्यक्ति | local person | d13s4 | multi-word phrase: parts appear separately or in a different form/order |
| निवासी | resident |  | absent: no related word found in any line |
| परिचय | introduction | d13s3 | inflected or respelled: a line has a related form |
| दर्शनीय स्थल | tourist attraction | d13s4 | multi-word phrase with inflected or reordered parts |
| पुराना शहर | old city | d13s2 | multi-word phrase: parts appear separately or in a different form/order |
| नदी का किनारा | riverside | d13s2 | multi-word phrase: parts appear separately or in a different form/order |
| चौराहा | intersection | d13s3 | inflected or respelled: a line has a related form |
| पहचानना | to recognize | d13s1 | inflected or respelled: a line has a related form |
| मिठाई | sweet | d13s3 | inflected or respelled: a line has a related form |
| बेझिझक | without hesitation |  | absent: no related word found in any line |
| सुखद यात्रा | pleasant journey | d13s9 | multi-word phrase: parts appear separately or in a different form/order |

## d14 (7)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| स्थानीय स्थान | local place | d14s2 | multi-word phrase: parts appear separately or in a different form/order |
| घूमने की जगह | place to visit | d14s1 | multi-word phrase: parts appear separately or in a different form/order |
| दर्शनीय स्थल | tourist attraction | d14s2 | multi-word phrase with inflected or reordered parts |
| दूरी | distance | d14s3 | inflected or respelled: a line has a related form |
| मिठाई | sweet | d14s3 | inflected or respelled: a line has a related form |
| नदी का किनारा | riverside | d14s5 | multi-word phrase: parts appear separately or in a different form/order |
| आराम करना | to relax | d14s5 | multi-word phrase: parts appear separately or in a different form/order |

## d15 (18)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| परिचय | introduction | d15s3 | inflected or respelled: a line has a related form |
| परिचय देना | to introduce oneself | d15s3 | multi-word phrase with inflected or reordered parts |
| परिचय पूछना | to ask someone to introduce themselves | d15s3 | multi-word phrase with inflected or reordered parts |
| मिलना | to meet | d15s1 | inflected or respelled: a line has a related form |
| मेज़बान | host | d15s1 | inflected or respelled: a line has a related form |
| आमंत्रित करना | to invite | d15s3 | multi-word phrase: parts appear separately or in a different form/order |
| शामिल होना | to join/participate | d15s3 | multi-word phrase: parts appear separately or in a different form/order |
| स्वीकार करना | to accept | d15s4 | multi-word phrase: parts appear separately or in a different form/order |
| अस्वीकार करना | to decline | d15s4 | multi-word phrase: parts appear separately or in a different form/order |
| आमंत्रण स्वीकार करना | to accept an invitation | d15s4 | multi-word phrase: parts appear separately or in a different form/order |
| निमंत्रण अस्वीकार करना | to decline an invitation | d15s5 | multi-word phrase: parts appear separately or in a different form/order |
| क्षमा करना | to forgive | d15s4 | multi-word phrase: parts appear separately or in a different form/order |
| क्षमा माँगना | to apologise | d15s5 | multi-word phrase: parts appear separately or in a different form/order |
| मेहमान | guest | d15s1 | inflected or respelled: a line has a related form |
| परिवार | family | d15s3 | inflected or respelled: a line has a related form |
| याद रखना | to remember | d15s5 | multi-word phrase: parts appear separately or in a different form/order |
| निमंत्रण देना | to invite | d15s5 | multi-word phrase: parts appear separately or in a different form/order |
| खुशी होना | to be happy | d15s3 | multi-word phrase: parts appear separately or in a different form/order |

## d16 (6)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| सांस्कृतिक परिस्थिति | cultural situation | d16s1 | multi-word phrase: parts appear separately or in a different form/order |
| प्रवेश के नियम | rules for entry | d16s1 | multi-word phrase: parts appear separately or in a different form/order |
| धार्मिक कार्यक्रम | religious ceremony | d16s1 | multi-word phrase: parts appear separately or in a different form/order |
| शिष्टाचार | etiquette |  | absent: no related word found in any line |
| संबोधन | form of address | d16s1 | inflected or respelled: a line has a related form |
| शामिल होना | to participate/attend | d16s1 | multi-word phrase: parts appear separately or in a different form/order |

## d17 (19)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| पर्यटक | tourist | d17s1 | inflected or respelled: a line has a related form |
| पर्यटन | tourism | d17s1 | inflected or respelled: a line has a related form |
| स्थानीय अनुभव | local experience | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| टूर गाइड | tour guide | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| ऐतिहासिक किला | historic fort | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| स्मारक | monument |  | absent: no related word found in any line |
| ऐतिहासिक इमारत | historic building | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| वास्तुकला | architecture |  | absent: no related word found in any line |
| ऐतिहासिक घटना | historical event | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| दस्तावेज | document |  | absent: no related word found in any line |
| प्रवेश टिकट | entry ticket | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| प्रवेश के नियम | rules for entry | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| तस्वीर लेना | to take photographs | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| स्थानीय कला | local art | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| जानकारी उपलब्ध होना | information being available | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| आयोजित किया जाना | to be held/organised | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| रास्ता बताना | to give directions | d17s1 | multi-word phrase with inflected or reordered parts |
| यात्रा की योजना बनाना | to plan a tour | d17s1 | multi-word phrase: parts appear separately or in a different form/order |
| यादगार | memorable | d17s1 | inflected or respelled: a line has a related form |

## d18 (9)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| दैनिक आवश्यकता | daily need | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| सामान रखने की जगह | place to keep luggage | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| कपड़े धुलवाना | to have clothes washed | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| प्रिंट करवाना | to get something printed | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| फोटो खिंचवाना | to have a photograph taken | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| पासपोर्ट आकार की फोटो | passport-size photograph | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| सुविधा उपलब्ध होना | facility being available | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| आवश्यकता होना | to need | d18s1 | multi-word phrase: parts appear separately or in a different form/order |
| बेझिझक पूछना | to ask freely (without hesitation) | d18s1 | multi-word phrase: parts appear separately or in a different form/order |

## d19 (7)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| परिचय करना | to introduce | d19s1 | multi-word phrase: parts appear separately or in a different form/order |
| परंपरा | tradition |  | absent: no related word found in any line |
| जूते उतारना | to take off shoes | d19s1 | multi-word phrase: parts appear separately or in a different form/order |
| चखना | to taste | d19s1 | inflected or respelled: a line has a related form |
| संकोच करना | to hesitate | d19s1 | multi-word phrase: parts appear separately or in a different form/order |
| समय बिताना | to spend time | d19s1 | multi-word phrase: parts appear separately or in a different form/order |
| आतिथ्य-सत्कार | hospitality | d19s1 | multi-word phrase: parts appear separately or in a different form/order |

## d20 (8)

| Word | English gloss | Scene (best guess) | Why it cannot match |
|---|---|---|---|
| त्योहार मनाना | to celebrate a festival | d20s1 | multi-word phrase: parts appear separately or in a different form/order |
| रीति-रिवाज | customs |  | absent: no related word found in any line |
| दीप/दीपक | lamp | d20s1 | multi-word phrase: parts appear separately or in a different form/order |
| मिठाई | sweet | d20s1 | inflected or respelled: a line has a related form |
| मेला | fair | d20s1 | inflected or respelled: a line has a related form |
| आमंत्रित करना | to invite | d20s1 | multi-word phrase: parts appear separately or in a different form/order |
| शामिल होना | to participate | d20s1 | multi-word phrase: parts appear separately or in a different form/order |
| त्योहार की शुभकामनाएँ | festival greetings | d20s1 | multi-word phrase: parts appear separately or in a different form/order |
