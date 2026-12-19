// General medicine information: what a medicine is used for, which symptoms it helps with, and its side effects.
// The information is stored once per active ingredient (generic name), so every brand of that ingredient shares it.
// The tables are created and filled when the server starts. Nothing is overwritten if it already exists,
// so anything you edit later in the database is kept.
const db = require("../db");

const INFO_TABLE = `CREATE TABLE IF NOT EXISTS medicine_info (
  id INT AUTO_INCREMENT PRIMARY KEY,
  generic_key VARCHAR(150) NOT NULL,
  uses VARCHAR(255) NOT NULL,
  side_effects TEXT NOT NULL,
  serious_effects TEXT NOT NULL,
  precautions TEXT NOT NULL,
  prescription TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_info_key (generic_key)
)`;

const SYMPTOMS_TABLE = `CREATE TABLE IF NOT EXISTS medicine_symptoms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  generic_key VARCHAR(150) NOT NULL,
  symptom VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_key_symptom (generic_key, symptom),
  INDEX idx_symptom (symptom)
)`;

// generic_key = the generic name in lower case. It is matched against the generic name of each medicine in the catalog.
// Lists use "|" between items. Dose amounts are left out on purpose: the pharmacist or doctor gives those.
const SEED = [
  {
    key: "paracetamol",
    uses: "Fever, headache, body ache, toothache and other mild pain",
    symptoms: ["fever", "headache", "body pain", "toothache", "mild pain", "muscle pain", "sore throat", "earache", "cold and flu", "period pain"],
    side: ["Usually well tolerated", "Nausea or mild stomach upset (uncommon)", "Skin rash (uncommon)"],
    serious: ["Allergic reaction: swollen face or lips, trouble breathing, severe rash", "Yellow skin or eyes, dark urine, or pain in the upper right belly (possible liver problem, often after taking too much)"],
    care: ["Never take more than the label or your doctor says. Too much paracetamol can seriously damage the liver.", "Many cold and flu products already contain paracetamol. Do not take two products with it at the same time.", "Ask a doctor first if you have liver disease or drink alcohol regularly."],
    rx: 0,
  },
  {
    key: "ibuprofen",
    uses: "Pain, swelling and fever",
    symptoms: ["headache", "toothache", "body pain", "muscle pain", "joint pain", "back pain", "period pain", "fever", "swelling", "sprain"],
    side: ["Stomach pain or heartburn", "Nausea or indigestion", "Diarrhea", "Dizziness or headache"],
    serious: ["Black or bloody stools, or vomiting blood", "Severe stomach pain", "Chest pain, shortness of breath, or swelling of the face, hands or feet", "Allergic reaction or wheezing"],
    care: ["Take with food or milk.", "Avoid if you have a stomach ulcer, kidney disease, or asthma that gets worse with painkillers.", "Do not combine with other painkillers of the same type (aspirin, diclofenac, naproxen).", "Ask a doctor first if you have heart disease or high blood pressure, or if you are pregnant."],
    rx: 0,
  },
  {
    key: "aspirin",
    uses: "Pain and fever (low-dose aspirin is also used to protect the heart, only on a doctor's advice)",
    symptoms: ["headache", "fever", "body pain", "toothache", "mild pain"],
    side: ["Stomach upset or heartburn", "Nausea", "Bruises or bleeds more easily"],
    serious: ["Black or bloody stools, or vomiting blood", "Ringing in the ears", "Allergic reaction: swelling, rash or wheezing"],
    care: ["Do not give to children or teenagers under 16 (risk of a rare serious illness called Reye's syndrome).", "Avoid if you have a stomach ulcer, a bleeding problem, or asthma triggered by painkillers.", "Take after food. Ask a doctor before using it in pregnancy or with blood thinners."],
    rx: 0,
  },
  {
    key: "diclofenac",
    uses: "Pain and swelling from joints, muscles, back, injuries and period pain",
    symptoms: ["joint pain", "back pain", "muscle pain", "swelling", "sprain", "arthritis", "period pain", "toothache"],
    side: ["Stomach pain or heartburn", "Nausea", "Diarrhea", "Headache or dizziness"],
    serious: ["Black or bloody stools, or vomiting blood", "Chest pain, breathlessness, or swelling of the face, legs or feet", "Yellow skin or eyes", "Allergic reaction"],
    care: ["Take with food, and for the shortest time needed.", "Avoid if you have a stomach ulcer, heart disease, or kidney or liver problems unless your doctor says it is safe.", "Do not combine with other painkillers of the same type (ibuprofen, aspirin, naproxen)."],
    rx: 0,
  },
  {
    key: "mefenamic acid",
    uses: "Period pain, toothache, headache and other mild to moderate pain",
    symptoms: ["period pain", "toothache", "headache", "mild pain", "muscle pain"],
    side: ["Nausea or stomach pain", "Diarrhea", "Dizziness or headache"],
    serious: ["Black or bloody stools, or vomiting blood", "Severe or lasting diarrhea", "Skin rash or allergic reaction"],
    care: ["Take with food.", "Normally used for no more than about a week at a time.", "Avoid if you have a stomach ulcer or kidney problems."],
    rx: 0,
  },
  {
    key: "amoxicillin",
    uses: "Bacterial infections such as throat, ear, sinus, chest and urine infections",
    symptoms: ["throat infection", "ear infection", "sinus infection", "chest infection", "urine infection", "tooth infection"],
    side: ["Diarrhea", "Nausea or vomiting", "Skin rash", "Thrush (white patches in the mouth or vaginal itching)"],
    serious: ["Swelling of the face or lips, trouble breathing, or a severe rash (allergy)", "Severe or bloody diarrhea", "Yellow skin or eyes"],
    care: ["Needs a doctor's prescription. Do not use if you are allergic to penicillin.", "Finish the course your doctor gave you, even if you feel better.", "It does not work on colds and flu, which are caused by viruses."],
    rx: 1,
  },
  {
    key: "amoxicillin + clavulanic acid",
    uses: "Bacterial infections such as throat, ear, sinus, chest, urine, skin and tooth infections",
    symptoms: ["throat infection", "ear infection", "sinus infection", "chest infection", "urine infection", "skin infection", "tooth infection"],
    side: ["Diarrhea", "Nausea or vomiting", "Skin rash", "Thrush (white patches in the mouth or vaginal itching)"],
    serious: ["Swelling of the face or lips, trouble breathing, or a severe rash (allergy)", "Severe or bloody diarrhea", "Yellow skin or eyes, dark urine (liver problem)"],
    care: ["Needs a doctor's prescription. Do not use if you are allergic to penicillin.", "Take at the start of a meal to reduce stomach upset.", "Finish the course your doctor gave you. It does not work on colds and flu."],
    rx: 1,
  },
  {
    key: "azithromycin",
    uses: "Bacterial infections of the throat, chest, sinuses, ears and skin",
    symptoms: ["throat infection", "chest infection", "sinus infection", "ear infection", "skin infection"],
    side: ["Nausea or vomiting", "Diarrhea", "Stomach pain", "Headache"],
    serious: ["Fast or irregular heartbeat, or fainting", "Severe or bloody diarrhea", "Severe rash or swelling of the face", "Yellow skin or eyes"],
    care: ["Needs a doctor's prescription.", "Antacids with aluminium or magnesium can reduce how well it works. Take them at least 2 hours apart.", "Tell your doctor if you have a heart rhythm problem or liver disease."],
    rx: 1,
  },
  {
    key: "ciprofloxacin",
    uses: "Bacterial infections of the urine, stomach and bowel, chest and skin",
    symptoms: ["urine infection", "burning urine", "bacterial diarrhea", "chest infection"],
    side: ["Nausea or diarrhea", "Headache or dizziness", "Skin more sensitive to sunlight"],
    serious: ["Pain or swelling in a tendon, for example the heel (stop the medicine and call your doctor)", "Numbness or tingling in the hands or feet", "Fast heartbeat, mood changes, or severe diarrhea", "Allergic reaction"],
    care: ["Needs a doctor's prescription.", "Do not take together with milk, calcium, iron or antacids. Keep them a few hours apart.", "Ask your doctor first if you are pregnant, have epilepsy, or are treating a child or teenager.", "Protect your skin from strong sun."],
    rx: 1,
  },
  {
    key: "metronidazole",
    uses: "Infections caused by bacteria and parasites, such as amoebic dysentery, giardia, and dental and vaginal infections",
    symptoms: ["amoebic dysentery", "diarrhea with mucus", "stomach infection", "tooth infection", "vaginal infection"],
    side: ["Metallic taste in the mouth", "Nausea or loss of appetite", "Headache or dizziness", "Dark urine"],
    serious: ["Numbness or tingling in the hands or feet", "Seizure or confusion", "Severe rash or allergic reaction"],
    care: ["Needs a doctor's prescription.", "Do not drink alcohol while taking it and for at least 48 hours after the last dose. It can cause vomiting and a racing heart.", "Tell your doctor if you have liver disease or are pregnant."],
    rx: 1,
  },
  {
    key: "cetirizine",
    uses: "Allergy symptoms such as sneezing, runny nose, itchy eyes and itchy skin or hives",
    symptoms: ["allergy", "sneezing", "runny nose", "itchy eyes", "watery eyes", "itching", "hives", "skin rash", "hay fever"],
    side: ["Sleepiness or tiredness", "Dry mouth", "Headache or dizziness"],
    serious: ["Swelling of the face or throat, or trouble breathing (rare)", "Fast heartbeat or trouble passing urine"],
    care: ["It can make you sleepy. Be careful when driving or using machines.", "Avoid alcohol while taking it.", "People with kidney problems may need a smaller amount. Ask a doctor or pharmacist."],
    rx: 0,
  },
  {
    key: "loratadine",
    uses: "Allergy symptoms such as sneezing, runny nose, itchy eyes and hives",
    symptoms: ["allergy", "sneezing", "runny nose", "itchy eyes", "watery eyes", "itching", "hives", "hay fever"],
    side: ["Headache", "Dry mouth", "Tiredness or mild sleepiness"],
    serious: ["Swelling of the face or throat, or trouble breathing (rare)", "Fast or pounding heartbeat"],
    care: ["Usually causes less sleepiness than some other allergy medicines, but see how it affects you before driving.", "Ask a doctor or pharmacist if you have liver or kidney problems."],
    rx: 0,
  },
  {
    key: "chlorpheniramine",
    uses: "Runny nose, sneezing and itching from colds and allergies",
    symptoms: ["runny nose", "sneezing", "allergy", "itching", "cold and flu", "watery eyes"],
    side: ["Drowsiness", "Dry mouth, nose or throat", "Blurred vision", "Trouble passing urine"],
    serious: ["Confusion or very fast heartbeat", "Allergic reaction"],
    care: ["It causes sleepiness. Do not drive or use machines until you know how it affects you, and avoid alcohol.", "Ask a doctor before using it if you have glaucoma, an enlarged prostate, or asthma.", "Take care with young children and older people."],
    rx: 0,
  },
  {
    key: "omeprazole",
    uses: "Acidity, heartburn, acid reflux and stomach ulcers",
    symptoms: ["acidity", "heartburn", "acid reflux", "indigestion", "stomach burning", "gastritis", "stomach ulcer", "sour taste"],
    side: ["Headache", "Stomach pain, gas or bloating", "Nausea", "Diarrhea or constipation"],
    serious: ["Severe or lasting diarrhea", "Black stools or vomiting blood", "Trouble or pain when swallowing", "Allergic reaction"],
    care: ["Take it about 30 minutes before a meal and swallow the capsule whole.", "See a doctor if the problem lasts more than 2 weeks, or if you lose weight, vomit often, or have trouble swallowing.", "Long-term use should be supervised by a doctor."],
    rx: 0,
  },
  {
    key: "esomeprazole",
    uses: "Acidity, heartburn, acid reflux and stomach ulcers",
    symptoms: ["acidity", "heartburn", "acid reflux", "indigestion", "stomach burning", "gastritis", "stomach ulcer"],
    side: ["Headache", "Stomach pain, gas or bloating", "Nausea", "Diarrhea or constipation"],
    serious: ["Severe or lasting diarrhea", "Black stools or vomiting blood", "Trouble or pain when swallowing", "Allergic reaction"],
    care: ["Take it at least 30 minutes before a meal.", "See a doctor if the problem lasts more than 2 weeks, or if you lose weight, vomit often, or have trouble swallowing.", "Long-term use should be supervised by a doctor."],
    rx: 0,
  },
  {
    key: "famotidine",
    uses: "Acidity, heartburn and stomach ulcers",
    symptoms: ["acidity", "heartburn", "acid reflux", "indigestion", "stomach burning", "stomach ulcer"],
    side: ["Headache", "Dizziness", "Constipation or diarrhea"],
    serious: ["Confusion (mostly in older people or people with kidney problems)", "Fast or irregular heartbeat", "Allergic reaction"],
    care: ["See a doctor if the problem lasts more than 2 weeks.", "People with kidney problems may need a lower amount. Ask a doctor or pharmacist."],
    rx: 0,
  },
  {
    key: "domperidone",
    uses: "Nausea, vomiting, bloating and a feeling of fullness after meals",
    symptoms: ["nausea", "vomiting", "bloating", "indigestion", "fullness after meals"],
    side: ["Dry mouth", "Headache", "Diarrhea or stomach cramps"],
    serious: ["Fast or irregular heartbeat, or fainting", "Breast swelling or unexpected milk flow"],
    care: ["Take 15 to 30 minutes before meals, for the shortest time needed.", "Ask your doctor first if you have heart disease, liver disease, or take other medicines that affect the heart rhythm."],
    rx: 0,
  },
  {
    key: "ondansetron",
    uses: "Strong nausea and vomiting, for example from infections or treatments",
    symptoms: ["vomiting", "nausea"],
    side: ["Headache", "Constipation", "Tiredness or dizziness"],
    serious: ["Fast or irregular heartbeat, or fainting", "Severe allergic reaction", "Severe stomach pain or severe constipation"],
    care: ["Usually prescribed by a doctor.", "Tell your doctor if you have a heart rhythm problem or take other medicines.", "Vomiting that does not stop needs a doctor, especially in children."],
    rx: 1,
  },
  {
    key: "loperamide",
    uses: "Sudden watery diarrhea",
    symptoms: ["diarrhea", "loose motions"],
    side: ["Constipation", "Stomach cramps or bloating", "Dizziness"],
    serious: ["A swollen, hard belly or severe constipation", "Fever, or blood or mucus in the stool (stop and see a doctor)", "Fast or irregular heartbeat if taken in large amounts"],
    care: ["Do not use it when there is blood in the stool or a high fever.", "Not for young children unless a doctor says so.", "Drink plenty of fluids or oral rehydration salts. See a doctor if it lasts more than 2 days."],
    rx: 0,
  },
  {
    key: "oral rehydration salt",
    uses: "Loss of water and salts from diarrhea or vomiting",
    symptoms: ["diarrhea", "loose motions", "vomiting", "dehydration", "weakness"],
    side: ["Usually none", "Vomiting if taken too fast (sip slowly)", "Bloating"],
    serious: ["Signs of worsening dehydration: very dry mouth, no urine for many hours, sunken eyes, extreme sleepiness", "Vomiting that does not stop, or blood in the stool"],
    care: ["Mix it only with the amount of clean water written on the packet. Too little or too much water makes it less safe.", "Use the mixed drink within 24 hours.", "See a doctor quickly if a baby, a young child or an older person is not improving."],
    rx: 0,
  },
  {
    key: "hyoscine",
    uses: "Stomach cramps and abdominal pain",
    symptoms: ["stomach cramps", "stomach pain", "abdominal pain", "period pain"],
    side: ["Dry mouth", "Dizziness", "Fast heartbeat", "Constipation"],
    serious: ["Eye pain with blurred vision", "Trouble passing urine", "Allergic reaction"],
    care: ["See a doctor if the pain is severe, lasts more than a day, or comes with fever, vomiting or blood in the stool.", "Avoid if you have glaucoma or an enlarged prostate unless a doctor says it is safe."],
    rx: 0,
  },
  {
    key: "lactulose",
    uses: "Constipation",
    symptoms: ["constipation", "hard stools"],
    side: ["Gas and bloating", "Stomach cramps", "Loose stools if you take too much"],
    serious: ["Severe stomach pain or vomiting", "Blood in the stool", "Signs of dehydration from long-lasting diarrhea"],
    care: ["It can take 1 to 2 days to work. Drink plenty of fluids.", "It contains sugars, so people with diabetes should ask a doctor or pharmacist."],
    rx: 0,
  },
  {
    key: "simethicone",
    uses: "Trapped gas, bloating and stomach fullness",
    symptoms: ["gas", "bloating", "stomach fullness", "infant colic"],
    side: ["Usually none", "Loose stools (rare)"],
    serious: ["Allergic reaction (very rare)"],
    care: ["See a doctor if the pain is severe or lasts more than a few days, or comes with fever, vomiting or blood in the stool."],
    rx: 0,
  },
  {
    key: "dextromethorphan",
    uses: "Dry, irritating cough",
    symptoms: ["dry cough", "cough"],
    side: ["Drowsiness or dizziness", "Nausea or stomach upset"],
    serious: ["Confusion, hallucinations or a very fast heartbeat", "Allergic reaction"],
    care: ["It is for a dry cough, not a cough that brings up a lot of phlegm.", "Do not take with some antidepressants (for example MAOIs) unless your doctor says so.", "Avoid alcohol. Do not give to young children unless a doctor advises it.", "See a doctor if the cough lasts more than 2 weeks or you cough up blood."],
    rx: 0,
  },
  {
    key: "ambroxol",
    uses: "Cough with thick phlegm and chest congestion",
    symptoms: ["cough with phlegm", "wet cough", "chest congestion", "phlegm"],
    side: ["Nausea or stomach upset", "Diarrhea", "Change in taste"],
    serious: ["Severe skin reaction (blisters, peeling) or swelling of the face", "Trouble breathing"],
    care: ["Drink plenty of fluids to help loosen phlegm.", "Ask a doctor first if you have a stomach ulcer or kidney or liver problems.", "See a doctor if the cough lasts more than 2 weeks or you have a high fever."],
    rx: 0,
  },
  {
    key: "pseudoephedrine",
    uses: "Blocked nose and sinus pressure from colds and allergies",
    symptoms: ["blocked nose", "nasal congestion", "sinus pressure", "cold and flu"],
    side: ["Trouble sleeping or restlessness", "Fast heartbeat", "Dry mouth", "Headache"],
    serious: ["Chest pain or a very fast or irregular heartbeat", "Severe headache or a big rise in blood pressure"],
    care: ["Avoid if you have high blood pressure, heart disease, an overactive thyroid, or an enlarged prostate unless a doctor says so.", "Avoid taking it late in the evening because it can keep you awake."],
    rx: 0,
  },
  {
    key: "salbutamol",
    uses: "Wheezing and shortness of breath from asthma and other lung conditions",
    symptoms: ["wheezing", "shortness of breath", "asthma", "cough with wheeze", "chest tightness"],
    side: ["Shaky hands (tremor)", "Fast heartbeat", "Headache or nervousness", "Muscle cramps"],
    serious: ["Chest pain or a very fast heartbeat", "Breathing getting worse, or no relief from the medicine (get urgent medical help)", "Allergic reaction"],
    care: ["Usually prescribed by a doctor. Needing it more and more often means the asthma is not under control, so see a doctor.", "Ask a doctor first if you have heart disease, an overactive thyroid or diabetes."],
    rx: 1,
  },
  {
    key: "montelukast",
    uses: "Preventing asthma attacks and long-term allergy symptoms such as a runny or blocked nose",
    symptoms: ["asthma", "allergy", "runny nose", "wheezing"],
    side: ["Headache", "Stomach pain", "Tiredness"],
    serious: ["Mood or behaviour changes: agitation, bad dreams, low mood or thoughts of self-harm (stop and call a doctor at once)", "Allergic reaction"],
    care: ["Needs a doctor's prescription.", "It is a preventer. It does not stop a sudden asthma attack.", "Parents should watch for mood or sleep changes in children."],
    rx: 1,
  },
  {
    key: "clotrimazole",
    uses: "Fungal skin infections such as ringworm, athlete's foot and thrush",
    symptoms: ["fungal infection", "ringworm", "athlete's foot", "skin itching", "itching", "vaginal itching"],
    side: ["Mild burning or stinging", "Redness or irritation where it is applied"],
    serious: ["Severe rash, swelling or blistering (allergic reaction)"],
    care: ["Keep using it for the full time on the label, even when the skin looks better.", "Keep the area clean and dry. Stop and see a doctor if it gets worse or does not improve in 2 weeks."],
    rx: 0,
  },
];

const join = (list) => list.join("|");

// Creates the tables, then adds any medicine information that is not there yet
async function ensureMedicineInfo() {
  await db.query(INFO_TABLE);
  await db.query(SYMPTOMS_TABLE);
  let added = 0;
  for (const m of SEED) {
    const [r] = await db.query(
      `INSERT IGNORE INTO medicine_info (generic_key, uses, side_effects, serious_effects, precautions, prescription)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [m.key, m.uses, join(m.side), join(m.serious), join(m.care), m.rx]
    );
    if (r.affectedRows === 1) {
      for (const s of m.symptoms) {
        await db.query("INSERT IGNORE INTO medicine_symptoms (generic_key, symptom) VALUES (?, ?)", [m.key, s]);
      }
      added++;
    }
  }
  if (added) console.log(`Added medicine information for ${added} medicines.`);
}

const split = (v) => String(v || "").split("|").map((s) => s.trim()).filter(Boolean);

module.exports = { ensureMedicineInfo, split };
