import { DDXPLUS_KB } from './ddxplus-kb.js';

export const OUT_OF_CATALOG_ID = 'out_of_catalog';
export const ORGAN_SYSTEM_FAMILIES = DDXPLUS_KB.organSystemFamilies;
export const CONDITIONS_CATALOG = DDXPLUS_KB.conditions;
export const EVIDENCES_CATALOG = DDXPLUS_KB.evidences;

const CONDITION_BY_ID = new Map(CONDITIONS_CATALOG.map((c) => [c.id, c]));
const CONDITION_BY_NAME = new Map(CONDITIONS_CATALOG.map((c) => [c.name, c]));

// Physician-oriented Review of Systems (ROS) & Past Medical History (PMH) Quick-Toggle Groups
export const DOCTOR_ROS_GROUPS = [
  {
    id: 'cardiopulmonary',
    label: 'Cardiopulmonary ROS',
    items: [
      { code: 'E_14', shortLabel: 'Chest pain at rest' },
      { code: 'E_218', shortLabel: 'Exertional chest pain' },
      { code: 'E_220', shortLabel: 'Pleuritic chest pain (worse w/ inspiration)' },
      { code: 'E_33', shortLabel: 'Pain relieved leaning forward' },
      { code: 'E_50', shortLabel: 'Diaphoresis / profuse sweating' },
      { code: 'E_66', shortLabel: 'Dyspnea / shortness of breath' },
      { code: 'E_217', shortLabel: 'Orthopnea (worse supine)' },
      { code: 'E_67', shortLabel: 'Paroxysmal nocturnal dyspnea (PND)' },
      { code: 'E_155', shortLabel: 'Palpitations / tachycardia' },
      { code: 'E_159', shortLabel: 'Syncope / loss of consciousness' },
      { code: 'E_201', shortLabel: 'Cough' },
      { code: 'E_77', shortLabel: 'Purulent / productive sputum' },
      { code: 'E_45', shortLabel: 'Hemoptysis (coughing blood)' },
      { code: 'E_214', shortLabel: 'Expiratory wheezing' }
    ]
  },
  {
    id: 'ent_airway',
    label: 'ENT & Upper Airway',
    items: [
      { code: 'E_194', shortLabel: 'Inspiratory stridor' },
      { code: 'E_190', shortLabel: 'Drooling / sialorrhea' },
      { code: 'E_65', shortLabel: 'Dysphagia / odynophagia' },
      { code: 'E_212', shortLabel: 'Hoarseness / dysphonia' },
      { code: 'E_97', shortLabel: 'Acute sore throat / pharyngitis' },
      { code: 'E_203', shortLabel: 'Paroxysmal coughing fits' },
      { code: 'E_202', shortLabel: 'Inspiratory whoop' },
      { code: 'E_181', shortLabel: 'Rhinorrhea / nasal congestion' },
      { code: 'E_182', shortLabel: 'Purulent greenish nasal discharge' },
      { code: 'E_103', shortLabel: 'Anosmia / loss of smell' }
    ]
  },
  {
    id: 'neuro_psych',
    label: 'Neuro & Neuromuscular',
    items: [
      { code: 'E_52', shortLabel: 'Diplopia (double vision)' },
      { code: 'E_172', shortLabel: 'Ptosis (eyelid drooping)' },
      { code: 'E_90', shortLabel: 'Fatigable muscle weakness' },
      { code: 'E_84', shortLabel: 'Symmetric limb weakness / paresis' },
      { code: 'E_93', shortLabel: 'Distal paresthesias / numbness in feet' },
      { code: 'E_63', shortLabel: 'Dysarthria / slurred speech' },
      { code: 'E_180', shortLabel: 'Oculogyric crisis (upward eye spasm)' },
      { code: 'E_205', shortLabel: 'Trismus / lockjaw' },
      { code: 'E_192', shortLabel: 'Acute torticollis / neck spasm' },
      { code: 'E_39', shortLabel: 'Confusion / altered mental status' },
      { code: 'E_111', shortLabel: 'Acute panic / fear of dying' }
    ]
  },
  {
    id: 'gi_abdomen',
    label: 'GI & Thoracic',
    items: [
      { code: 'E_210', shortLabel: 'Hematemesis (vomiting blood)' },
      { code: 'E_211', shortLabel: 'Forceful / recurrent vomiting' },
      { code: 'E_148', shortLabel: 'Nausea' },
      { code: 'E_173', shortLabel: 'Heartburn / acidity / acid reflux' },
      { code: 'E_215', shortLabel: 'Pain worse postprandially' },
      { code: 'E_140', shortLabel: 'Melena (black tarry stools)' },
      { code: 'E_51', shortLabel: 'Acute diarrhea' },
      { code: 'E_188', shortLabel: 'Acholic pale stools / dark urine' },
      { code: 'E_221', shortLabel: 'Groin pain worse w/ cough/strain' }
    ]
  },
  {
    id: 'systemic_allergy',
    label: 'Systemic, Derm & Heme',
    items: [
      { code: 'E_91', shortLabel: 'Fever / pyrexia' },
      { code: 'E_94', shortLabel: 'Chills / rigors' },
      { code: 'E_129', shortLabel: 'Diffuse rash / urticaria' },
      { code: 'E_92', shortLabel: 'Acute facial flushing' },
      { code: 'E_151', shortLabel: 'Localized edema / limb or lip swelling' },
      { code: 'E_154', shortLabel: 'Conjunctival / skin pallor' },
      { code: 'E_178', shortLabel: 'Unexplained mucosal bleeding / bruising' },
      { code: 'E_162', shortLabel: 'Unintentional weight loss' },
      { code: 'E_89', shortLabel: 'Severe fatigue / prostration' },
      { code: 'E_9', shortLabel: 'Cervical / generalized lymphadenopathy' }
    ]
  },
  {
    id: 'pmh_risk',
    label: 'PMH & Risk Factors (Hx)',
    items: [
      { code: 'E_104', shortLabel: 'Hx Hypertension (HTN)' },
      { code: 'E_69', shortLabel: 'Hx Diabetes Mellitus' },
      { code: 'E_105', shortLabel: 'Hx Dyslipidemia' },
      { code: 'E_79', shortLabel: 'Active / prior tobacco smoking' },
      { code: 'E_106', shortLabel: 'Hx Congestive Heart Failure (CHF)' },
      { code: 'E_109', shortLabel: 'Prior DVT / Pulmonary Embolism' },
      { code: 'E_196', shortLabel: 'Recent surgery (< 4 wks)' },
      { code: 'E_110', shortLabel: 'Prolonged immobilization' },
      { code: 'E_34', shortLabel: 'Active malignancy / cancer' },
      { code: 'E_124', shortLabel: 'Hx Asthma' },
      { code: 'E_123', shortLabel: 'Hx COPD' },
      { code: 'E_42', shortLabel: 'Known allergen / food / sting exposure' },
      { code: 'E_15', shortLabel: 'Recent antipsychotic / neuroleptic use' }
    ]
  }
];

// Actionable Physician Bedside Order Sets mapped to diagnostic pathways
const LEGACY_ORDER_SETS = {
  ecg_troponin_cath: {
    title: 'ACS / Acute Cardiac Rule-Out Order Set',
    disposition: 'Emergency Department Cardiac Bay · Continuous Telemetry',
    orders: [
      'STAT 12-Lead ECG within 10 minutes of arrival (evaluate ST-elevation / depression / T-wave inversion)',
      'Serial High-Sensitivity Cardiac Troponin I/T (0h and 1h/2h delta protocol)',
      'Portable Chest Radiograph (CXR) to evaluate mediastinum & pulmonary vasculature',
      'CBC, BMP, Coagulation panel (PT/INR, aPTT), Lipid panel, D-dimer if aortic/PE overlap',
      'Bedside POCUS (parasternal/apical views for regional wall motion & pericardial effusion)'
    ]
  },
  ctpa_chest_imaging: {
    title: 'Acute Cardiopulmonary & Thoracic Imaging Order Set',
    disposition: 'Emergency Department / Acute Observation · Pulse Oximetry Monitoring',
    orders: [
      'Upright Chest Radiograph (PA & Lateral) or Lung Ultrasound (sliding sign, B-lines, consolidation)',
      'CT Pulmonary Angiography (CTPA) if Wells PE > 4.0 or age-adjusted D-dimer elevated',
      'Arterial or Venous Blood Gas (ABG/VBG), Serum Lactate, CBC w/ differential, BMP',
      'BNP / NT-proBNP and serial Troponin if right-heart strain or cardiogenic pulmonary edema suspected',
      'Sputum & blood cultures ×2 prior to empiric antimicrobials if febrile/septic'
    ]
  },
  airway_laryngoscopy_abg: {
    title: 'Acute Airway & Bronchospasm Stabilization Order Set',
    disposition: 'Resuscitation / Airway Cart at Bedside · Continuous SpO2 & EtCO2',
    orders: [
      'Immediate airway assessment · keep patient in position of comfort; prepare difficult-airway cart',
      'IM Epinephrine (0.3–0.5 mg 1:1000 anterolateral thigh) immediately if Anaphylaxis suspected',
      'Nebulized Epinephrine / Dexamethasone (0.6 mg/kg) if Croup/stridor; SABA + Ipratropium if bronchospasm',
      'Lateral soft-tissue neck radiograph or fiberoptic nasolaryngoscopy (ENT/Anesthesia standby if Epiglottitis)',
      'Peak Expiratory Flow (PEF) or bedside spirometry once airway is stable'
    ]
  },
  neuro_emg_lp_head_ct: {
    title: 'Acute Neuromuscular & Cranial Neuro Workup Order Set',
    disposition: 'Neurology Consultation · Serial Respiratory Mechanics (NIF / FVC)',
    orders: [
      'Measure Forced Vital Capacity (FVC) & Negative Inspiratory Force (NIF) to monitor bulbar/diaphragmatic strength',
      'Lumbar Puncture (CSF protein & cell count for albuminocytologic dissociation in Guillain-Barré)',
      'Electrodiagnostic study (EMG / Nerve Conduction Velocity) & repetitive nerve stimulation',
      'Serum Anti-AChR & Anti-MuSK antibodies (Myasthenia Gravis); Diphenhydramine / Benztropine IV if Acute Dystonia',
      'Non-contrast Head CT / MRI Brain & Orbits if focal cranial nerve deficit or central etiology suspected'
    ]
  },
  gi_endoscopy_contrast_ct: {
    title: 'Esophageal, Hepatobiliary & Acute Thoracoabdominal Order Set',
    disposition: 'NPO Status · Large-Bore IV Access ×2 · GI / Surgical Consult as Indicated',
    orders: [
      'CT Chest/Abdomen/Pelvis with water-soluble oral (Gastrografin) & IV contrast if Boerhaave rupture suspected',
      'Type & Screen, CBC, CMP (AST, ALT, Alk Phos, Total/Direct Bilirubin), Serum Lipase, Lactate',
      'Proton Pump Inhibitor (IV Pantoprazole 80 mg bolus if upper GI bleed/hematemesis)',
      'Focused inguinal / abdominal exam (assess hernia reducibility vs. strangulation)',
      'Urgent Upper Endoscopy (EGD) or Multiphasic Pancreatic CT protocol per imaging findings'
    ]
  },
  targeted_serology_cbc_outpatient: {
    title: 'Targeted Hematologic, Infectious & Autoimmune Workup',
    disposition: 'Ambulatory / Urgent Clinic or Targeted Isolation per Pathogen Risk',
    orders: [
      'CBC with differential, Reticulocyte count, Serum Iron, Ferritin, TIBC, Vitamin B12 / Folate',
      '4th-Generation HIV-1/2 Ag/Ab combination assay + quantitative HIV RNA PCR if acute retroviral syndrome suspected',
      'Multiplex Respiratory Viral PCR (Influenza A/B, SARS-CoV-2, RSV) or Rapid Strep / Monospot',
      'ANA, anti-dsDNA, Complement C3/C4, ESR, CRP, Urinalysis w/ microscopy if systemic autoimmune flare',
      'Strict viral hemorrhagic fever isolation & public health notification if epidemiologic exposure present'
    ]
  }
};

const PATHOLOGY_ORDER_SETS = {
  anaphylaxis: {
    workupPathway: 'anaphylaxis_resuscitation',
    systemOnePathway: 'airway_laryngoscopy_abg',
    orderSetTitle: 'Anaphylaxis Resuscitation & Airway Stabilization Order Set',
    disposition: 'Resuscitation Bay · Continuous Cardiorespiratory & Airway Monitoring',
    urgentOrders: [
      'IM Epinephrine 0.3–0.5 mg (1:1000) anterolateral thigh STAT (repeat q5–15m PRN)',
      'Immediate airway assessment, high-flow O2, supine positioning w/ leg elevation & isotonic IVF bolus'
    ],
    diagnosticWorkup: [
      'Continuous telemetry, SpO2, NIBP q5m, and serum tryptase (within 1–3h of onset)'
    ],
    therapeutics: [
      'IV/PO H1 + H2 antihistamines (Diphenhydramine + Famotidine) + IV Methylprednisolone',
      'Nebulized SABA (Albuterol) if persistent bronchospasm or wheezing'
    ],
    returnPrecautions: [
      'Monitor >=4–6h for biphasic anaphylaxis; prescribe 2-pack Epinephrine auto-injector and Allergy referral'
    ],
    contraindicatedOrAvoid: [
      'Do not delay IM Epinephrine for antihistamines or corticosteroids'
    ]
  },
  epiglottitis: {
    workupPathway: 'epiglottitis_airway_emergency',
    systemOnePathway: 'airway_laryngoscopy_abg',
    orderSetTitle: 'Acute Epiglottitis Airway Emergency Order Set',
    disposition: 'Resuscitation / OR Airway Standby · ENT & Anesthesia STAT',
    urgentOrders: [
      'Keep patient upright in position of comfort; mobilize ENT & Anesthesia for difficult-airway standby',
      'Controlled fiberoptic nasolaryngoscopy in OR/resuscitation suite; humidified O2'
    ],
    diagnosticWorkup: [
      'Blood cultures ×2 after airway secured; lateral soft-tissue neck radiograph only if stable'
    ],
    therapeutics: [
      'IV Ceftriaxone 2 g STAT (or Cefotaxime) + Vancomycin if MRSA risk + IV Dexamethasone'
    ],
    returnPrecautions: [
      'ICU admission for continuous airway monitoring until supraglottic edema resolves'
    ],
    contraindicatedOrAvoid: [
      'Avoid agitating oral exam, tongue blade depression, or forcing supine posture'
    ]
  },
  croup: {
    workupPathway: 'croup_airway_protocol',
    systemOnePathway: 'airway_laryngoscopy_abg',
    orderSetTitle: 'Acute Croup (Laryngotracheobronchitis) Airway Order Set',
    disposition: 'Urgent ED / Acute Observation · SpO2 & Stridor Monitoring',
    urgentOrders: [
      'Nebulized racemic epinephrine if inspiratory stridor at rest or marked retractions',
      'Keep calm/upright with blow-by humidified O2 as needed for hypoxemia'
    ],
    diagnosticWorkup: [
      'Clinical diagnosis; pulse oximetry and Westley Croup Score reassessment at 30–60 min'
    ],
    therapeutics: [
      'Single-dose Dexamethasone 0.6 mg/kg PO/IM/IV (max 10–16 mg)'
    ],
    returnPrecautions: [
      'Observe >=3–4h post-racemic dose for rebound stridor; return STAT for drooling or cyanosis'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine chest radiography or antibiotics in classic viral croup'
    ]
  },
  larygospasm: {
    workupPathway: 'laryngospasm_airway_protocol',
    systemOnePathway: 'airway_laryngoscopy_abg',
    orderSetTitle: 'Acute Laryngospasm Airway Clearance & Trigger Control Order Set',
    disposition: 'Resuscitation / Acute Airway Observation · Continuous SpO2 & EtCO2',
    urgentOrders: [
      'Jaw thrust / Larson maneuver, gentle positive-pressure CPAP with 100% O2, suction secretions',
      'Prepare airway cart & ENT/Anesthesia standby if refractory glottic closure'
    ],
    diagnosticWorkup: [
      'Continuous pulse oximetry, capnography, and post-event laryngoscopy if recurrent'
    ],
    therapeutics: [
      'Humidified oxygen, treat underlying reflux (PPI) or irritant trigger; inhaled bronchodilator if bronchospasm'
    ],
    returnPrecautions: [
      'Monitor for post-obstructive negative-pressure pulmonary edema; ENT/SLP follow-up'
    ],
    contraindicatedOrAvoid: [
      'Avoid aggressive blind suctioning that triggers vagal glottic spasm'
    ]
  },
  urti: {
    workupPathway: 'urti_outpatient_supportive',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Uncomplicated Viral URTI Outpatient Supportive Care Plan',
    disposition: 'Outpatient / Primary Care Self-Care',
    urgentOrders: [],
    diagnosticWorkup: [
      'Clinical diagnosis; supportive observation without routine laboratory or radiographic testing'
    ],
    therapeutics: [
      'Oral hydration, acetaminophen/ibuprofen PRN for fever or myalgias, isotonic saline nasal spray',
      'Honey/dextromethorphan or lozenges for symptomatic cough relief'
    ],
    returnPrecautions: [
      'Return for persistent fever >3–5 days, shortness of breath, chest pain, or worsening after day 7'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine systemic antibiotics for uncomplicated viral upper respiratory infection'
    ]
  },
  viral_pharyngitis: {
    workupPathway: 'viral_pharyngitis_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Pharyngitis Outpatient Evaluation & Supportive Plan',
    disposition: 'Outpatient / Primary Care Clinic',
    urgentOrders: [],
    diagnosticWorkup: [
      'Modified Centor (McIsaac) clinical score; Rapid Antigen Detection Test (RADT) only if Centor >= 2'
    ],
    therapeutics: [
      'Warm saline gargles, oral analgesics (ibuprofen/acetaminophen), oral hydration',
      'Targeted penicillin/amoxicillin only if GAS RADT or throat culture confirms bacterial pharyngitis'
    ],
    returnPrecautions: [
      'Return immediately for muffled voice, inability to swallow secretions, trismus, or neck swelling'
    ],
    contraindicatedOrAvoid: [
      'Avoid empiric antibiotics when viral features (cough, rhinorrhea, conjunctivitis) predominate'
    ]
  },
  acute_otitis_media: {
    workupPathway: 'acute_otitis_media_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Otitis Media Outpatient Management Plan',
    disposition: 'Outpatient / Urgent Care Clinic',
    urgentOrders: [],
    diagnosticWorkup: [
      'Pneumatic otoscopy confirming tympanic membrane bulging, erythema, and middle-ear effusion'
    ],
    therapeutics: [
      'Scheduled analgesia (acetaminophen or ibuprofen); watchful waiting vs. high-dose Amoxicillin if severe/bilateral'
    ],
    returnPrecautions: [
      'Return for postauricular tenderness, persistent fever >48–72h, vertigo, or headache'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine decongestants or antihistamines for middle-ear effusion'
    ]
  },
  acute_laryngitis: {
    workupPathway: 'acute_laryngitis_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Viral Laryngitis Outpatient Voice-Rest Plan',
    disposition: 'Outpatient / Primary Care Clinic',
    urgentOrders: [],
    diagnosticWorkup: [
      'Clinical evaluation of dysphonia; refer for outpatient ENT stroboscopy only if hoarseness persists >4 weeks'
    ],
    therapeutics: [
      'Relative voice rest (avoid whispering), steam/humidification, hydration, antipyretic analgesics'
    ],
    returnPrecautions: [
      'Seek urgent care if breathing difficulty, noisy inspiration, or inability to swallow develops'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine oral corticosteroids or systemic antibiotics in uncomplicated acute viral laryngitis'
    ]
  },
  allergic_sinusitis: {
    workupPathway: 'allergic_sinusitis_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Allergic Rhinosinusitis Outpatient Control Plan',
    disposition: 'Outpatient / Primary Care Clinic',
    urgentOrders: [],
    diagnosticWorkup: [
      'Clinical allergy & nasal mucosa assessment; reserve allergen IgE panel for refractory cases'
    ],
    therapeutics: [
      'Intranasal corticosteroid spray (Fluticasone/Mometasone) daily + 2nd-gen non-sedating oral antihistamine (Cetirizine/Loratadine)',
      'Isotonic saline nasal irrigation and aeroallergen trigger mitigation'
    ],
    returnPrecautions: [
      'Return for high fever, unilateral facial swelling, visual changes, or symptoms >10 days'
    ],
    contraindicatedOrAvoid: [
      'Avoid topical nasal decongestants >3 days (rhinitis medicamentosa risk)'
    ]
  },
  acute_rhinosinusitis: {
    workupPathway: 'rhinosinusitis_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Rhinosinusitis Outpatient Management Plan',
    disposition: 'Outpatient / Primary Care Clinic',
    urgentOrders: [],
    diagnosticWorkup: [
      'Clinical assessment for viral (<10d) vs. acute bacterial rhinosinusitis (>=10d or double-sickening)'
    ],
    therapeutics: [
      'Saline nasal irrigation, intranasal corticosteroid, oral analgesics; Amoxicillin-Clavulanate only if bacterial criteria met'
    ],
    returnPrecautions: [
      'Return urgently for periorbital edema, diplopia, severe frontal headache, or altered mental status'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine sinus CT imaging or early antibiotics for symptoms <10 days without severe onset'
    ]
  },
  chronic_rhinosinusitis: {
    workupPathway: 'chronic_rhinosinusitis_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Chronic Rhinosinusitis Outpatient Maintenance Plan',
    disposition: 'Outpatient Primary Care / ENT Follow-Up',
    urgentOrders: [],
    diagnosticWorkup: [
      'Outpatient ENT nasal endoscopy or low-dose non-contrast sinus CT if refractory to medical therapy'
    ],
    therapeutics: [
      'Daily high-volume saline nasal irrigation + topical intranasal corticosteroid spray; evaluate polyps/asthma overlap'
    ],
    returnPrecautions: [
      'Return for acute orbital pain, vision changes, or high fever'
    ],
    contraindicatedOrAvoid: [
      'Avoid repeated short antibiotic courses without endoscopic or imaging evidence of bacterial superinfection'
    ]
  },
  possible_nstemi_stemi: {
    workupPathway: 'acs_ischemic_ruleout',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Acute Coronary Syndrome (STEMI / NSTEMI) Order Set',
    disposition: 'Emergency Department Cardiac Bay · Continuous Telemetry & Cath Lab Standby',
    urgentOrders: [
      'STAT 12-Lead ECG (<10 min of arrival); activate Cardiac Cath Lab immediately if STEMI',
      'Chewable Aspirin 162–325 mg STAT (unless contraindicated), IV access ×2, continuous telemetry'
    ],
    diagnosticWorkup: [
      'Serial 0h / 1h High-Sensitivity Cardiac Troponin I/T delta protocol',
      'Portable CXR (evaluate pulmonary edema/mediastinum), CBC, BMP, PT/INR, aPTT, Lipid panel, Bedside POCUS'
    ],
    therapeutics: [
      'Sublingual/IV Nitroglycerin for ongoing ischemic pain (if SBP > 90 mmHg & no RV infarct/PDE5i)',
      'Anticoagulation (Heparin/Enoxaparin) + P2Y12 inhibitor + high-intensity Statin per Cardiology/TIMI risk'
    ],
    returnPrecautions: [
      'Immediate defibrillator pads & ACLS readiness for ventricular arrhythmia or cardiogenic shock'
    ],
    contraindicatedOrAvoid: [
      'Avoid NSAIDs (other than Aspirin) and premature discharge before serial troponin clearance'
    ]
  },
  unstable_angina: {
    workupPathway: 'acs_ischemic_ruleout',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Unstable Angina / Acute Ischemic Rule-Out Order Set',
    disposition: 'Emergency Department Cardiac Telemetry / Inpatient Cardiology',
    urgentOrders: [
      'STAT 12-Lead ECG (<10 min), Chewable Aspirin 162–325 mg, continuous cardiac telemetry'
    ],
    diagnosticWorkup: [
      'Serial 0h / 1h High-Sensitivity Troponin, BMP, CBC, Lipid panel, Portable CXR, Echocardiogram'
    ],
    therapeutics: [
      'Sublingual Nitroglycerin PRN, Beta-blocker if normotensive, Anticoagulation + Cardiology consult for early invasive strategy'
    ],
    returnPrecautions: [
      'Escalate immediately if recurrent rest angina, dynamic ST changes, or troponin elevation develops'
    ],
    contraindicatedOrAvoid: [
      'Avoid outpatient exercise stress testing while active rest/crescendo angina is present'
    ]
  },
  stable_angina: {
    workupPathway: 'stable_angina_ischemic',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Stable Angina Ischemic Evaluation & Guideline Therapy Order Set',
    disposition: 'Cardiology Evaluation / Accelerated Chest Pain Unit',
    urgentOrders: [
      '12-Lead ECG to exclude acute ST-T ischemic changes'
    ],
    diagnosticWorkup: [
      'Baseline CBC, CMP, Lipid panel, HbA1c, and outpatient Exercise/Pharmacologic Stress Echo or Coronary CTA'
    ],
    therapeutics: [
      'Aspirin 81 mg daily, high-intensity Statin, Beta-blocker (or CCB) for antianginal control, SL Nitroglycerin PRN'
    ],
    returnPrecautions: [
      'Instruct patient to seek emergency care immediately if chest pain occurs at rest or lasts >15 min'
    ],
    contraindicatedOrAvoid: [
      'Avoid attributing new-onset or accelerating symptoms to stable angina without ECG/troponin exclusion'
    ]
  },
  acute_pulmonary_edema: {
    workupPathway: 'acute_pulmonary_edema_chf',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Acute Decompensated Heart Failure & Pulmonary Edema Order Set',
    disposition: 'Resuscitation / ED Critical Care · Upright Posture & Continuous Monitoring',
    urgentOrders: [
      'Sit patient upright; initiate Non-Invasive Ventilation (BiPAP/CPAP) for respiratory distress/hypoxemia',
      'IV Furosemide 40–80 mg STAT + IV Nitroglycerin infusion if hypertensive (SBP > 110 mmHg)'
    ],
    diagnosticWorkup: [
      'Portable CXR (alveolar edema/cardiomegaly), Bedside POCUS (bilateral B-lines, LV EF), BNP/NT-proBNP',
      '12-Lead ECG, serial hs-Troponin (rule out ischemic trigger), BMP, ABG/VBG, Strict I&Os'
    ],
    therapeutics: [
      'Titrate loop diuretic & vasodilator to respiratory relief and urine output; treat arrhythmia/ACS trigger'
    ],
    returnPrecautions: [
      'Intubate early if worsening hypercapnia, exhaustion, or cardiogenic shock develops'
    ],
    contraindicatedOrAvoid: [
      'Avoid aggressive IV fluid boluses or acute negative-inotrope beta-blocker loading during flash edema'
    ]
  },
  pericarditis: {
    workupPathway: 'pericarditis_antiinflammatory',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Acute Pericarditis Diagnostic & Anti-Inflammatory Order Set',
    disposition: 'Urgent Cardiology / ED Evaluation (Admit if Effusion, Fever >38°C, or Tamponade)',
    urgentOrders: [
      '12-Lead ECG (diffuse concave ST elevation & PR depression) + Bedside POCUS to exclude pericardial effusion/tamponade'
    ],
    diagnosticWorkup: [
      'hs-Troponin (exclude myopericarditis), CRP, ESR, CBC, BMP, Transthoracic Echocardiogram, CXR'
    ],
    therapeutics: [
      'High-dose NSAID (Ibuprofen 600 mg TID w/ PPI gastroprotection) + Colchicine 0.5–0.6 mg BID × 3 months',
      'Strict physical exertion restriction until symptoms and CRP normalize'
    ],
    returnPrecautions: [
      'Return STAT for hypotension, worsening dyspnea, dizziness, or muffled heart sounds (tamponade)'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine systemic corticosteroids as first-line therapy (increases recurrence risk)'
    ]
  },
  myocarditis: {
    workupPathway: 'myocarditis_telemetry',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Suspected Myocarditis Inpatient Telemetry & Cardiology Order Set',
    disposition: 'Inpatient Telemetry / Cardiac Care Unit · Cardiology Consult',
    urgentOrders: [
      'Continuous telemetry monitoring for arrhythmia/heart block; 12-Lead ECG STAT'
    ],
    diagnosticWorkup: [
      'Serial hs-Troponin, BNP/NT-proBNP, CRP/ESR, Viral respiratory/enteroviral PCR, Transthoracic Echocardiogram, Cardiac MRI'
    ],
    therapeutics: [
      'Supportive hemodynamic monitoring, guideline heart-failure therapy if reduced EF, strict exercise restriction >=3–6 mo'
    ],
    returnPrecautions: [
      'Escalate to ICU/mechanical circulatory support if cardiogenic shock or sustained VT develops'
    ],
    contraindicatedOrAvoid: [
      'Avoid high-dose NSAIDs in acute myocarditis (may worsen myocardial injury) and avoid competitive exertion'
    ]
  },
  psvt: {
    workupPathway: 'arrhythmia_svt_cardioversion',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Supraventricular Tachycardia (PSVT) Acute Conversion Order Set',
    disposition: 'Emergency Department Monitored Bay · Defibrillator Pads Ready',
    urgentOrders: [
      '12-Lead ECG + continuous rhythm strip; synchronized cardioversion (50–100J) immediately if unstable',
      'If stable: Modified Valsalva maneuver -> IV Adenosine 6 mg rapid push (then 12 mg PRN) via large proximal IV'
    ],
    diagnosticWorkup: [
      'Post-conversion 12-Lead ECG (evaluate pre-excitation/WPW delta wave), BMP, Mg2+, TSH, Troponin if chest pain'
    ],
    therapeutics: [
      'IV Diltiazem or Metoprolol if refractory to Adenosine and no pre-excitation; Cardiology/EP follow-up'
    ],
    returnPrecautions: [
      'Return for syncope, chest pain, or sustained palpitations unresponsive to vagal maneuvers'
    ],
    contraindicatedOrAvoid: [
      'Avoid AV-nodal blockers if wide-complex irregular tachycardia / WPW atrial fibrillation is suspected'
    ]
  },
  atrial_fibrillation: {
    workupPathway: 'arrhythmia_afib_rate_control',
    systemOnePathway: 'ecg_troponin_cath',
    orderSetTitle: 'Atrial Fibrillation Rate/Rhythm & Stroke Prevention Order Set',
    disposition: 'Emergency Department Monitored Bay / Cardiology Evaluation',
    urgentOrders: [
      '12-Lead ECG confirming irregularly irregular rhythm without P waves; synchronized cardioversion if hemodynamically unstable'
    ],
    diagnosticWorkup: [
      'CBC, BMP, Magnesium, TSH/Free T4, Troponin if ischemic symptoms, Transthoracic Echocardiogram'
    ],
    therapeutics: [
      'Rate control (IV/PO Metoprolol or Diltiazem) targeting HR < 110 bpm; assess CHA2DS2-VASc & HAS-BLED for anticoagulation (DOAC)'
    ],
    returnPrecautions: [
      'Return STAT for focal neurological deficits, syncope, chest pain, or worsening dyspnea'
    ],
    contraindicatedOrAvoid: [
      'Avoid electrical/pharmacologic cardioversion without TEE or >=3 wks anticoagulation if onset >48h or unknown'
    ]
  },
  pulmonary_embolism: {
    workupPathway: 'pulmonary_embolism_vte',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Acute Pulmonary Embolism (PE) Risk-Stratification & Anticoagulation Order Set',
    disposition: 'Emergency Department Acute Bay · Continuous Pulse Oximetry & Telemetry',
    urgentOrders: [
      'Wells PE stratification; initiate empiric therapeutic anticoagulation (LMWH/UFH) if high clinical probability & no bleed risk',
      'Supplemental O2 for SpO2 < 92%; Pertinent PERT activation if massive/submassive RV strain'
    ],
    diagnosticWorkup: [
      'CT Pulmonary Angiography (CTPA) (or V/Q scan if contrast-allergic/renal failure)',
      'Bedside POCUS (RV dilation/McConnell sign), Bilateral Lower-Extremity Venous Duplex, hs-Troponin, BNP, D-dimer, CBC/BMP/Coags'
    ],
    therapeutics: [
      'Therapeutic anticoagulation (DOAC/LMWH/UFH); systemic thrombolysis or catheter thrombectomy if hypotensive/massive PE'
    ],
    returnPrecautions: [
      'Monitor closely for hemodynamic collapse, syncope, or bleeding complications on anticoagulation'
    ],
    contraindicatedOrAvoid: [
      'Avoid delaying anticoagulation pending imaging in high-probability unstable PE'
    ]
  },
  spontaneous_pneumothorax: {
    workupPathway: 'spontaneous_pneumothorax_pleural',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Spontaneous Pneumothorax Decompression & Thoracic Order Set',
    disposition: 'Emergency Department Acute Bay · Thoracic Surgery / Tube Thoracostomy Readiness',
    urgentOrders: [
      'Needle decompression (2nd ICS MCL or 4th/5th ICS AAL) / finger thoracostomy STAT if tension physiology',
      'High-flow supplemental O2; needle aspiration or small-bore pigtail chest tube if large (>=2–3 cm) or symptomatic'
    ],
    diagnosticWorkup: [
      'Upright Inspiratory Chest Radiograph (CXR) or Bedside Lung Ultrasound (absent lung sliding / lung point)'
    ],
    therapeutics: [
      'IV analgesia, water-seal suction drainage if chest tube placed; serial repeat CXR at 4–6h'
    ],
    returnPrecautions: [
      'Prohibit air travel and scuba diving until complete radiographic resolution and thoracic clearance'
    ],
    contraindicatedOrAvoid: [
      'Avoid positive-pressure ventilation before pleural decompression if pneumothorax is suspected'
    ]
  },
  bronchospasm_acute_asthma_exacerbation: {
    workupPathway: 'asthma_exacerbation_bronchodilator',
    systemOnePathway: 'airway_laryngoscopy_abg',
    orderSetTitle: 'Acute Asthma Exacerbation Bronchodilator & Steroid Order Set',
    disposition: 'Emergency Department Acute Respiratory Bay · Continuous SpO2',
    urgentOrders: [
      'Inhaled SABA (Albuterol 2.5–5 mg) + Ipratropium 0.5 mg nebulized q20min × 3',
      'Systemic corticosteroid STAT (Prednisone 40–60 mg PO or Methylprednisolone 60–125 mg IV)'
    ],
    diagnosticWorkup: [
      'Continuous pulse oximetry, Peak Expiratory Flow (PEF) pre/post bronchodilator, VBG/CXR only if severe/refractory'
    ],
    therapeutics: [
      'IV Magnesium Sulfate 2 g over 20 min if severe/life-threatening exacerbation (PEF < 40%)',
      'Targeted O2 to maintain SpO2 93–95%'
    ],
    returnPrecautions: [
      'Discharge with asthma action plan, inhaled corticosteroid controller + SABA rescue, and 48h follow-up'
    ],
    contraindicatedOrAvoid: [
      'Avoid sedatives/anxiolytics and routine antibiotics in uncomplicated asthma flare'
    ]
  },
  acute_copd_exacerbation_infection: {
    workupPathway: 'copd_exacerbation_niv',
    systemOnePathway: 'airway_laryngoscopy_abg',
    orderSetTitle: 'Acute COPD Exacerbation & NIV Respiratory Support Order Set',
    disposition: 'Emergency Department Respiratory Bay / Observation',
    urgentOrders: [
      'Controlled O2 titrated to target SpO2 88–92%; initiate NIV (BiPAP) early if acute hypercapnic acidosis (pH < 7.35)',
      'Nebulized Albuterol + Ipratropium + systemic Prednisone 40 mg PO/IV × 5 days'
    ],
    diagnosticWorkup: [
      'PA/Lat CXR (rule out pneumonia/pneumothorax), ABG or VBG (assess PaCO2/pH), CBC, BMP, BNP/Troponin'
    ],
    therapeutics: [
      'Guideline empiric antibiotic (Azithromycin or Doxycycline) if increased sputum purulence + volume/dyspnea'
    ],
    returnPrecautions: [
      'Monitor mental status and repeat blood gas 1–2h after starting NIV; intubate if worsening acidosis'
    ],
    contraindicatedOrAvoid: [
      'Avoid uncontrolled high-flow O2 (>92% SpO2) that worsens V/Q mismatch and hypercapnia'
    ]
  },
  pneumonia: {
    workupPathway: 'pneumonia_cap_workup',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Community-Acquired Pneumonia (CAP) Workup & CURB-65 Order Set',
    disposition: 'CURB-65 Stratified (Outpatient if 0–1 · Ward if 2 · ICU if >=3)',
    urgentOrders: [
      'Supplemental O2 if SpO2 < 92%; isotonic IVF resuscitation if hypotensive/septic'
    ],
    diagnosticWorkup: [
      'PA & Lateral Chest Radiograph (CXR) or Lung US, Pulse Oximetry',
      'CBC w/ diff, BMP, Procalcitonin; Blood cultures ×2 & sputum culture if inpatient/severe'
    ],
    therapeutics: [
      'Guideline CAP antimicrobials (Outpatient: Amoxicillin/Doxycycline or Macrolide/Beta-lactam if comorbid; Inpatient: Ceftriaxone + Azithromycin or Respiratory Fluoroquinolone)'
    ],
    returnPrecautions: [
      'Return STAT for worsening dyspnea, inability to tolerate PO, confusion, or persistent fever >48–72h'
    ],
    contraindicatedOrAvoid: [
      'Avoid delaying first antibiotic dose >4h in hospitalized/septic pneumonia'
    ]
  },
  bronchiolitis: {
    workupPathway: 'bronchiolitis_supportive',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Acute Bronchiolitis Airway Clearance & Hydration Order Set',
    disposition: 'Acute Observation / Inpatient Ward if Hypoxemic or Poor PO Intake',
    urgentOrders: [
      'Gentle nasal suctioning and supplemental O2 (HFNC if moderate-severe work of breathing) for SpO2 < 90%'
    ],
    diagnosticWorkup: [
      'Continuous pulse oximetry, respiratory rate & hydration assessment; RSV/viral PCR if cohorting needed'
    ],
    therapeutics: [
      'IV/NG hydration if poor oral feeding; supportive fever control'
    ],
    returnPrecautions: [
      'Monitor for apnea, nasal flaring, grunting, or <50% normal fluid intake'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine albuterol, systemic corticosteroids, or antibiotics in typical viral bronchiolitis'
    ]
  },
  bronchitis: {
    workupPathway: 'bronchitis_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Bronchitis Outpatient Supportive Order Set',
    disposition: 'Outpatient / Primary Care Clinic',
    urgentOrders: [],
    diagnosticWorkup: [
      'Clinical diagnosis; obtain CXR only if abnormal vital signs (HR >100, RR >24, T >38°C) or focal lung exam'
    ],
    therapeutics: [
      'Supportive hydration, humidified air, honey/antitussive PRN, SABA inhaler only if wheezing'
    ],
    returnPrecautions: [
      'Counsel that cough commonly lasts 2–3 weeks; return for high fever, dyspnea, or hemoptysis'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine empiric antibiotics in uncomplicated acute bronchitis'
    ]
  },
  whooping_cough: {
    workupPathway: 'whooping_cough_pertussis',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Pertussis (Whooping Cough) Droplet Isolation & Macrolide Order Set',
    disposition: 'Droplet Isolation (5 Days) · Outpatient or Pediatric Inpatient Obs if Apnea/Cyanosis',
    urgentOrders: [
      'Initiate Droplet Isolation precautions immediately; continuous SpO2 monitoring if post-tussive cyanosis'
    ],
    diagnosticWorkup: [
      'Nasopharyngeal swab for Bordetella pertussis PCR & culture; CBC w/ diff (lymphocytosis check)'
    ],
    therapeutics: [
      'Azithromycin 5-day course (or TMP-SMX if macrolide-intolerant) + post-exposure prophylaxis for close/household contacts'
    ],
    returnPrecautions: [
      'Notify Public Health Department; return STAT for apneic spells, post-tussive dehydration, or respiratory distress'
    ],
    contraindicatedOrAvoid: [
      'Avoid delaying isolation/macrolide therapy while awaiting PCR confirmation in classic paroxysmal whoop'
    ]
  },
  tuberculosis: {
    workupPathway: 'tuberculosis_airborne',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Suspected Pulmonary Tuberculosis Airborne Isolation & RIPE Order Set',
    disposition: 'Airborne Isolation (Negative-Pressure Room / N95) · Public Health Alert',
    urgentOrders: [
      'Place patient in Airborne Isolation (AIIR negative-pressure room) with surgical mask on patient & N95 for staff'
    ],
    diagnosticWorkup: [
      'PA & Lateral CXR (apical cavitation/infiltrate), 3× induced sputum AFB smears/cultures + MTB/RIF NAAT PCR',
      'Baseline HIV 4th-gen screen, CMP/LFTs, CBC, visual acuity/color check prior to Ethambutol'
    ],
    therapeutics: [
      '4-drug RIPE initiation (Rifampin, Isoniazid, Pyrazinamide, Ethambutol) + Pyridoxine (Vitamin B6) under ID/Public Health'
    ],
    returnPrecautions: [
      'Report to Public Health TB control for DOT and contact tracing'
    ],
    contraindicatedOrAvoid: [
      'Avoid fluoroquinolone monotherapy before ruling out TB (masks diagnosis and induces resistance)'
    ]
  },
  pulmonary_neoplasm: {
    workupPathway: 'pulmonary_neoplasm_oncology',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Suspected Pulmonary Neoplasm Staging & Tissue Diagnosis Order Set',
    disposition: 'Urgent Pulmonology / Thoracic Oncology Referral (Admit if Obstruction/SVC/Hypercalcemia)',
    urgentOrders: [],
    diagnosticWorkup: [
      'Contrast CT Chest & Upper Abdomen (liver/adrenal staging), CBC, CMP (calcium, Alk Phos, LFTs)',
      'Bronchoscopy / EBUS or CT-guided core biopsy referral + PET-CT staging'
    ],
    therapeutics: [
      'Smoking cessation support, symptom/pain control, treat post-obstructive infection or hypercalcemia if present'
    ],
    returnPrecautions: [
      'Return STAT for massive hemoptysis, acute stridor, facial/arm plethora (SVC syndrome), or severe confusion'
    ],
    contraindicatedOrAvoid: [
      'Avoid delaying cross-sectional CT staging when hemoptysis + weight loss + smoking history coexist'
    ]
  },
  bronchiectasis: {
    workupPathway: 'bronchiectasis_pulmonary',
    systemOnePathway: 'ctpa_chest_imaging',
    orderSetTitle: 'Bronchiectasis HRCT & Airway Clearance Order Set',
    disposition: 'Outpatient Pulmonology (Inpatient if Hypoxemic Flare or Hemoptysis)',
    urgentOrders: [],
    diagnosticWorkup: [
      'High-Resolution CT (HRCT) Chest without contrast, Sputum bacterial + AFB/NTM fungal cultures, Spirometry'
    ],
    therapeutics: [
      'Targeted airway clearance therapy (oscillatory PEP, chest physiotherapy, nebulized hypertonic saline)',
      'Culture-guided antimicrobials (covering Pseudomonas if colonized) during acute exacerbations'
    ],
    returnPrecautions: [
      'Return urgently for frank hemoptysis, fever, or worsening resting dyspnea'
    ],
    contraindicatedOrAvoid: [
      'Avoid chronic inhaled corticosteroids unless comorbid asthma/ABPA is confirmed'
    ]
  },
  panic_attack: {
    workupPathway: 'panic_attack_outpatient',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Panic Episode Reassurance & Outpatient Behavioral Plan',
    disposition: 'Quiet Outpatient Bay · Supportive Reassurance & Primary Care Follow-Up',
    urgentOrders: [],
    diagnosticWorkup: [
      'Complete vital signs and pulse oximetry (SpO2)',
      '12-Lead ECG if chest pain or palpitations present; POC glucose & TSH only if atypical presentation'
    ],
    therapeutics: [
      'Calm reassurance, paced diaphragmatic breathing coaching, CBT & outpatient behavioral health follow-up'
    ],
    returnPrecautions: [
      'Return for persistent chest pressure, syncope, focal weakness, or acute suicidal ideation'
    ],
    contraindicatedOrAvoid: [
      'Avoid unnecessary invasive testing or high-radiation chest imaging when vital signs and exam are reassuring'
    ]
  },
  acute_dystonic_reactions: {
    workupPathway: 'acute_dystonia_anticholinergic',
    systemOnePathway: 'neuro_emg_lp_head_ct',
    orderSetTitle: 'Acute Drug-Induced Dystonia Anticholinergic Reversal Order Set',
    disposition: 'Emergency Department Urgent Bay · Airway Observation',
    urgentOrders: [
      'Diphenhydramine 25–50 mg IV/IM or Benztropine 1–2 mg IV/IM STAT; assess airway/laryngeal involvement'
    ],
    diagnosticWorkup: [
      'Medication reconciliation for dopamine-receptor antagonists (antipsychotics, metoclopramide, prochlorperazine)'
    ],
    therapeutics: [
      'Hold offending neuroleptic/antiemetic agent; prescribe oral Diphenhydramine or Benztropine × 48–72h to prevent recurrence'
    ],
    returnPrecautions: [
      'Return immediately for recurrent neck spasm, oculogyric crisis, tongue protrusion, or stridor'
    ],
    contraindicatedOrAvoid: [
      'Avoid re-exposing patient to the offending dopamine antagonist without Psychiatry/Prescriber review'
    ]
  },
  cluster_headache: {
    workupPathway: 'cluster_headache_acute',
    systemOnePathway: 'neuro_emg_lp_head_ct',
    orderSetTitle: 'Acute Cluster Headache High-Flow O2 & Triptan Abortive Order Set',
    disposition: 'Urgent ED / Outpatient Neurology Bay',
    urgentOrders: [
      '100% High-Flow Oxygen (12–15 L/min via non-rebreather mask × 15–20 min) STAT + Sumatriptan 6 mg SC (or intranasal)'
    ],
    diagnosticWorkup: [
      'Focused cranial nerve & Horner syndrome exam; MRI Brain w/ pituitary/cavernous views if first lifetime attack or atypical'
    ],
    therapeutics: [
      'Transitional Prednisone taper + Verapamil prophylaxis initiation (obtain baseline ECG prior to Verapamil)'
    ],
    returnPrecautions: [
      'Return for fever, neck stiffness, papilledema, or persistent focal neurologic deficit'
    ],
    contraindicatedOrAvoid: [
      'Avoid opioid analgesics and avoid triptans in uncontrolled hypertension or coronary/cerebrovascular disease'
    ]
  },
  guillain_barr_syndrome: {
    workupPathway: 'gbs_neuromuscular_icu',
    systemOnePathway: 'neuro_emg_lp_head_ct',
    orderSetTitle: 'Guillain-Barré Syndrome (GBS) Neuromuscular & ICU Monitoring Order Set',
    disposition: 'Inpatient Neurology / ICU Stepdown · Serial Respiratory Mechanics',
    urgentOrders: [
      'Measure Forced Vital Capacity (FVC) & Negative Inspiratory Force (NIF) q2–4h (intubate if FVC <20 mL/kg or NIF >-30 cmH2O)',
      'Continuous telemetry for autonomic instability (brady/tachyarrhythmias, labile BP)'
    ],
    diagnosticWorkup: [
      'Lumbar Puncture (CSF albuminocytologic dissociation: elevated protein, normal WBC)',
      'Electrodiagnostic Nerve Conduction Study / EMG; BMP, CK, Campylobacter/CMV/EBV serology as indicated'
    ],
    therapeutics: [
      'Early IVIG (0.4 g/kg/day × 5 days) OR Plasmapheresis (PLEX); DVT prophylaxis & neuropathic pain control'
    ],
    returnPrecautions: [
      'Immediate ICU escalation for bulbar weakness, aspiration, or declining FVC/NIF'
    ],
    contraindicatedOrAvoid: [
      'Avoid succinylcholine (hyperkalemia risk) and avoid corticosteroids (ineffective in GBS)'
    ]
  },
  myasthenia_gravis: {
    workupPathway: 'myasthenia_gravis_workup',
    systemOnePathway: 'neuro_emg_lp_head_ct',
    orderSetTitle: 'Myasthenia Gravis Bulbar/Respiratory & Antibody Order Set',
    disposition: 'Urgent Neurology Consultation (ICU if Myasthenic Crisis / Dyspnea)',
    urgentOrders: [
      'Serial FVC & NIF bedside respiratory mechanics if dyspnea, dysphagia, or dysarthria present'
    ],
    diagnosticWorkup: [
      'Serum Anti-AChR, Anti-MuSK, and Anti-LRP4 autoantibodies; Contrast Chest CT (evaluate thymoma)',
      'Repetitive Nerve Stimulation (RNS) / Single-Fiber EMG; Thyroid function panel'
    ],
    therapeutics: [
      'Pyridostigmine trial (hold if intubated); IVIG or Plasmapheresis (PLEX) + steroids for myasthenic crisis'
    ],
    returnPrecautions: [
      'Avoid precipitating drugs (aminoglycosides, fluoroquinolones, MgSO4, beta-blockers); return STAT for dyspnea/choking'
    ],
    contraindicatedOrAvoid: [
      'Avoid neuromuscular-blocking triggers (aminoglycosides, magnesium, macrolides) during acute weakness'
    ]
  },
  boerhaave: {
    workupPathway: 'boerhaave_surgical_gi',
    systemOnePathway: 'gi_endoscopy_contrast_ct',
    orderSetTitle: 'Boerhaave Esophageal Rupture Resuscitation & Surgical Order Set',
    disposition: 'Emergent Thoracic Surgery / ICU Resuscitation · Strict NPO',
    urgentOrders: [
      'Strict NPO, 2× large-bore IVs, isotonic IVF resuscitation, STAT Thoracic Surgery consult',
      'Broad-spectrum IV antibiotics (Piperacillin-Tazobactam or Meropenem + Fluconazole) + IV Pantoprazole'
    ],
    diagnosticWorkup: [
      'CT Chest/Abdomen w/ water-soluble oral contrast (Gastrografin) esophagography',
      'Portable CXR (pneumomediastinum, left pleural effusion), Type & Screen, CBC, CMP, Serum Lactate, Blood cultures ×2'
    ],
    therapeutics: [
      'Emergent surgical repair / endoscopic stenting or drainage per Thoracic Surgery + IV analgesia'
    ],
    returnPrecautions: [
      'Immediate hemodynamic/sepsis monitoring in Surgical ICU'
    ],
    contraindicatedOrAvoid: [
      'Avoid oral intake, blind NG tube insertion, or barium oral contrast (mediastinitis risk)'
    ]
  },
  spontaneous_rib_fracture: {
    workupPathway: 'spontaneous_rib_fracture_msk',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Spontaneous / Cough-Induced Rib Fracture Analgesia & CXR Order Set',
    disposition: 'Outpatient / Urgent Care · Pulmonary Toilet & Pain Control',
    urgentOrders: [],
    diagnosticWorkup: [
      'Upright PA & Lateral Chest Radiograph (CXR) to rule out underlying pneumothorax, hemothorax, or infiltrate',
      'Evaluate cough etiology and bone mineral density (DEXA / Ca2+ / Vitamin D) if atraumatic fragility fracture'
    ],
    therapeutics: [
      'Scheduled multimodal analgesia (Acetaminophen + NSAID / topical lidocaine patch), incentive spirometry q1–2h awake',
      'Targeted cough suppression if post-tussive rib stress fracture'
    ],
    returnPrecautions: [
      'Return immediately for acute shortness of breath, fever, productive sputum, or dizziness'
    ],
    contraindicatedOrAvoid: [
      'Avoid circumferential chest taping or rib binders (impairs deep inspiration and promotes atelectasis)'
    ]
  },
  gerd: {
    workupPathway: 'gerd_outpatient',
    systemOnePathway: 'gi_endoscopy_contrast_ct',
    orderSetTitle: 'Gastroesophageal Reflux Disease (GERD) Evaluation & PPI Order Set',
    disposition: 'Outpatient Primary Care / GI (ECG First if Acute Chest Pain)',
    urgentOrders: [],
    diagnosticWorkup: [
      '12-Lead ECG +/- hs-Troponin if acute chest pain presentation to exclude cardiac ischemia',
      'Reserve outpatient upper GI endoscopy for alarm features (dysphagia, weight loss, GI bleeding, age >60)'
    ],
    therapeutics: [
      'Empiric PPI (Omeprazole 20 mg daily 30 min pre-breakfast × 4–8 wks), antacid/alginate PRN',
      'Head-of-bed elevation, avoid late meals (<3h pre-sleep), limit caffeine/alcohol/trigger foods'
    ],
    returnPrecautions: [
      'Return urgently for exertional chest pressure, diaphoresis, dysphagia, black stools, or vomiting blood'
    ],
    contraindicatedOrAvoid: [
      'Avoid dismissing atypical chest pain as reflux without cardiac screening in older/risk-factor patients'
    ]
  },
  inguinal_hernia: {
    workupPathway: 'inguinal_hernia_surgical',
    systemOnePathway: 'gi_endoscopy_contrast_ct',
    orderSetTitle: 'Inguinal Hernia Surgical Reducibility & Imaging Order Set',
    disposition: 'Outpatient General Surgery (Emergent NPO/Surgery if Incarcerated/Strangulated)',
    urgentOrders: [
      'Immediate bedside exam for reducibility, erythema, severe tenderness, or bowel obstruction signs (NPO + IVF if incarcerated)'
    ],
    diagnosticWorkup: [
      'Groin Ultrasound (or CT Abdomen/Pelvis w/ contrast if obstruction/strangulation suspected)',
      'CBC, BMP, Serum Lactate if acute pain, vomiting, or irreducible mass'
    ],
    therapeutics: [
      'Gentle manual reduction only if non-strangulated (<4h); elective vs. emergent surgical herniorrhaphy consult'
    ],
    returnPrecautions: [
      'Return STAT for irreducible bulge, escalating groin pain, skin discoloration, fever, or bilious vomiting'
    ],
    contraindicatedOrAvoid: [
      'Avoid forceful taxis/reduction if skin erythema, fever, leukocytosis, or suspected strangulation is present'
    ]
  },
  pancreatic_neoplasm: {
    workupPathway: 'pancreatic_neoplasm_workup',
    systemOnePathway: 'gi_endoscopy_contrast_ct',
    orderSetTitle: 'Suspected Pancreatic Neoplasm Multiphasic CT & GI/Oncology Order Set',
    disposition: 'Urgent GI / Hepatobiliary Surgery & Oncology Workup',
    urgentOrders: [],
    diagnosticWorkup: [
      'Multiphasic Pancreatic-Protocol Contrast CT Abdomen/Pelvis',
      'CMP (AST/ALT/Alk Phos/Total & Direct Bilirubin), Serum Lipase, CBC, Coagulation panel, CA 19-9',
      'GI referral for EUS-FNA tissue diagnosis (+/- ERCP biliary stenting if obstructive jaundice/cholangitis)'
    ],
    therapeutics: [
      'Multimodal analgesia, pancreatic enzyme replacement if steatorrhea, nutrition & oncology coordination'
    ],
    returnPrecautions: [
      'Return STAT for fever/rigors with jaundice (cholangitis), intractable vomiting, or GI bleeding'
    ],
    contraindicatedOrAvoid: [
      'Avoid attributing painless jaundice or acholic stools + weight loss to benign dyspepsia'
    ]
  },
  ebola: {
    workupPathway: 'ebola_vhf_isolation',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Viral Hemorrhagic Fever (Ebola) Strict Isolation & Supportive Order Set',
    disposition: 'Strict VHF Isolation (Negative-Pressure Room · PAPR/PPE) · Public Health Alert',
    urgentOrders: [
      'Immediate strict contact/droplet/airborne VHF isolation + full barrier PPE/PAPR; notify Infection Control & CDC/Public Health STAT',
      'Aggressive isotonic IVF & electrolyte replacement; monitor for hemorrhagic/hypovolemic shock'
    ],
    diagnosticWorkup: [
      'BSL-4 Filovirus RT-PCR via public health reference lab; dedicated closed-system POC CBC, BMP, LFTs, coags & Malaria RDT'
    ],
    therapeutics: [
      'Approved monoclonal antibody therapy (Inmazeb or Ebanga) per ID/CDC + ICU organ & hemodynamic support'
    ],
    returnPrecautions: [
      'Maintain strict exposure log, waste containment, and public health contact tracing'
    ],
    contraindicatedOrAvoid: [
      'Avoid routine phlebotomy transport or invasive procedures without dedicated VHF biosafety containment'
    ]
  },
  scombroid_food_poisoning: {
    workupPathway: 'scombroid_antihistamine',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Scombroid Histamine Toxicity Antihistamine & Supportive Order Set',
    disposition: 'Urgent Care / ED Observation (2–4h) · Public Health Foodborne Report',
    urgentOrders: [
      'H1 + H2 receptor blockade STAT (Diphenhydramine 25–50 mg IV/PO + Famotidine 20 mg IV/PO)',
      'Isotonic IVF bolus if vasodilatory hypotension; inhaled SABA if bronchospasm'
    ],
    diagnosticWorkup: [
      'Dietary history (tuna, mackerel, mahi-mahi, dark-fleshed fish within 10–90 min); monitor vitals & SpO2'
    ],
    therapeutics: [
      'Continue oral H1/H2 antihistamines for 24–48h until flushing, headache, and GI symptoms resolve'
    ],
    returnPrecautions: [
      'Reassure patient condition is histamine toxicity (not true fish IgE allergy); notify local health department'
    ],
    contraindicatedOrAvoid: [
      'Avoid unnecessary long-term fish-allergy labeling when scombroid toxidrome is confirmed'
    ]
  },
  localized_edema: {
    workupPathway: 'localized_edema_dvt_eval',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Localized Edema DVT Rule-Out & Venous/Systemic Order Set',
    disposition: 'Outpatient Urgent Imaging / Vascular Evaluation',
    urgentOrders: [],
    diagnosticWorkup: [
      'Unilateral limb: Wells DVT score + Compression Venous Duplex Ultrasound +/- age-adjusted D-dimer',
      'Bilateral/dependent: BMP, Urinalysis, LFTs, BNP, medication review (calcium-channel blockers)'
    ],
    therapeutics: [
      'Therapeutic anticoagulation (DOAC) if DVT confirmed; leg elevation & compression stockings if venous insufficiency'
    ],
    returnPrecautions: [
      'Return STAT for acute dyspnea, pleuritic chest pain, hemoptysis, or rapidly spreading erythema/fever'
    ],
    contraindicatedOrAvoid: [
      'Avoid starting empiric diuretics for unilateral limb swelling before ruling out DVT'
    ]
  },
  hiv_initial_infection: {
    workupPathway: 'hiv_acute_retroviral',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Retroviral Syndrome (HIV) Diagnostic & Rapid ART Order Set',
    disposition: 'Outpatient Infectious Disease / Primary Care Rapid Linkage',
    urgentOrders: [],
    diagnosticWorkup: [
      '4th-Generation HIV-1/2 Ag/Ab immunoassay + quantitative HIV-1 RNA viral load PCR (window-period sensitive)',
      'Comprehensive STI panel (RPR, GC/CT NAAT), Hepatitis B/C serologies, CBC w/ diff, CMP/LFTs'
    ],
    therapeutics: [
      'Rapid ART initiation linkage (Infectious Disease), CD4/genotype baseline, partner notification & transmission counseling'
    ],
    returnPrecautions: [
      'Return urgently for severe headache, photophobia/neck stiffness, dyspnea, or inability to tolerate PO'
    ],
    contraindicatedOrAvoid: [
      'Avoid relying on antibody-only rapid HIV tests during acute seroconversion illness'
    ]
  },
  influenza: {
    workupPathway: 'influenza_outpatient_antiviral',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Acute Influenza Antiviral & Supportive Care Order Set',
    disposition: 'Outpatient / Primary Care (Admit if Hypoxemic or High-Risk Decompensation)',
    urgentOrders: [],
    diagnosticWorkup: [
      'Multiplex Respiratory Viral PCR (Influenza A/B, SARS-CoV-2, RSV); pulse oximetry'
    ],
    therapeutics: [
      'Oseltamivir 75 mg PO BID × 5 days if within 48h of onset, hospitalized, or high-risk; hydration & acetaminophen/ibuprofen'
    ],
    returnPrecautions: [
      'Return STAT for shortness of breath, chest pain, persistent high fever >3–4 days, or recurrence after initial improvement (secondary bacterial pneumonia)'
    ],
    contraindicatedOrAvoid: [
      'Avoid aspirin in pediatric/adolescent influenza (Reye syndrome risk) and avoid routine antibiotics without bacterial superinfection'
    ]
  },
  chagas: {
    workupPathway: 'chagas_parasitic_workup',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Chagas Disease (Trypanosoma cruzi) Serology & Cardiac Screen Order Set',
    disposition: 'Outpatient Infectious Disease & Cardiology Evaluation',
    urgentOrders: [],
    diagnosticWorkup: [
      'Trypanosoma cruzi IgG serology ×2 assays (or blood PCR/smear if acute phase); CBC, CMP',
      '12-Lead ECG (evaluate RBBB, LAFB, AV block) + Transthoracic Echocardiogram'
    ],
    therapeutics: [
      'Infectious Disease consultation for Benznidazole or Nifurtimox antiparasitic therapy'
    ],
    returnPrecautions: [
      'Return STAT for syncope, palpitations, chest pain, or progressive dysphagia/constipation'
    ],
    contraindicatedOrAvoid: [
      'Avoid missing baseline ECG/Echocardiogram screening for occult Chagasic cardiomyopathy'
    ]
  },
  anemia: {
    workupPathway: 'anemia_hematology_workup',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Anemia Etiology & Hematologic Deficiency Order Set',
    disposition: 'Outpatient Primary Care / Hematology (ED Transfusion if Symptomatic/Unstable)',
    urgentOrders: [],
    diagnosticWorkup: [
      'CBC w/ MCV/RDW, Reticulocyte count, Peripheral blood smear, Serum Iron, Ferritin, TIBC, Vitamin B12 & Folate',
      'Source evaluation (gynecologic bleeding history, FOBT/GI endoscopy referral if iron deficiency)'
    ],
    therapeutics: [
      'Targeted replacement (oral/IV iron, B12, or folate) tailored to smear/ferritin indices; PRBC transfusion if Hgb <7 or hemodynamic symptoms'
    ],
    returnPrecautions: [
      'Return STAT for syncope, chest pain, melena, hematemesis, or severe resting dyspnea'
    ],
    contraindicatedOrAvoid: [
      'Avoid empiric iron supplementation without confirming iron deficiency and investigating occult GI blood loss'
    ]
  },
  sle: {
    workupPathway: 'sle_autoimmune_workup',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Systemic Lupus Erythematosus (SLE) Autoimmune & Renal Order Set',
    disposition: 'Outpatient Rheumatology (Admit if Lupus Nephritis, Serositis, or CNS Flare)',
    urgentOrders: [],
    diagnosticWorkup: [
      'ANA, anti-dsDNA, anti-Smith, Complement C3/C4, ESR, CRP, CBC w/ diff, CMP',
      'Urinalysis w/ microscopy & Urine Protein-to-Creatinine Ratio (UPCR) to screen for lupus nephritis'
    ],
    therapeutics: [
      'Rheumatology referral for Hydroxychloroquine initiation/optimization +/- short corticosteroid bridge for active flare'
    ],
    returnPrecautions: [
      'Return STAT for chest pain (pericarditis/PE), hemoptysis, foamy urine/edema, or new neurologic symptoms'
    ],
    contraindicatedOrAvoid: [
      'Avoid live-attenuated vaccines during active immunosuppression and avoid prolonged high-dose steroids without Rheum plan'
    ]
  },
  sarcoidosis: {
    workupPathway: 'sarcoidosis_multisystem_workup',
    systemOnePathway: 'targeted_serology_cbc_outpatient',
    orderSetTitle: 'Sarcoidosis Multisystem Staging & Organ Screen Order Set',
    disposition: 'Outpatient Pulmonology / Multispecialty Evaluation',
    urgentOrders: [],
    diagnosticWorkup: [
      'PA & Lateral CXR / Chest CT (bilateral hilar lymphadenopathy), Serum ACE, Serum Calcium & 25-OH/1,25-(OH)2 Vitamin D',
      'Pulmonary Function Tests (spirometry + DLCO), 12-Lead ECG (conduction block screen), Ophthalmologic slit-lamp exam, CMP/Urinalysis'
    ],
    therapeutics: [
      'Pulmonology consultation for EBUS-TBNA tissue biopsy confirmation; systemic corticosteroids only if symptomatic/organ-threatening'
    ],
    returnPrecautions: [
      'Return STAT for syncope, palpitations, vision loss/eye pain, or progressive dyspnea'
    ],
    contraindicatedOrAvoid: [
      'Avoid empiric steroids before excluding mycobacterial/fungal granulomatous infection'
    ]
  }
};

export const CLINICAL_ORDER_SETS = { ...LEGACY_ORDER_SETS };
for (const entry of Object.values(PATHOLOGY_ORDER_SETS)) {
  if (!CLINICAL_ORDER_SETS[entry.workupPathway]) {
    CLINICAL_ORDER_SETS[entry.workupPathway] = {
      title: entry.orderSetTitle,
      disposition: entry.disposition,
      orders: [...entry.urgentOrders, ...entry.diagnosticWorkup, ...entry.therapeutics]
    };
  }
}

export function computeClinicalEsiLevel(winner, cdrs) {
  const sev = winner?.ddxSeverity ?? 4;
  if (sev === 1 || (cdrs?.hasCriticalRedFlag && sev <= 2)) return 1;
  if (
    sev === 2 ||
    cdrs?.hasCriticalRedFlag ||
    (cdrs?.heartPathway?.score ?? 0) >= 4 ||
    (cdrs?.wellsPe?.score ?? 0) >= 4.5
  ) {
    return 2;
  }
  if (sev === 3 || (cdrs?.curb65?.score ?? 0) >= 2) return 3;
  if (sev === 4) return 4;
  return 5;
}

const BENIGN_ENT_IDS = new Set([
  'urti',
  'viral_pharyngitis',
  'acute_otitis_media',
  'acute_laryngitis',
  'allergic_sinusitis',
  'acute_rhinosinusitis',
  'chronic_rhinosinusitis'
]);

const CARDIAC_PATHWAY_IDS = new Set([
  'acs_ischemic_ruleout',
  'stable_angina_ischemic',
  'pericarditis_antiinflammatory',
  'myocarditis_telemetry',
  'acute_pulmonary_edema_chf',
  'arrhythmia_svt_cardioversion',
  'arrhythmia_afib_rate_control',
  'anaphylaxis_resuscitation',
  'boerhaave_surgical_gi'
]);

export function resolveClinicalOrderSet({ winner, cdrs, esiLevel, telemetry, evidences = [] } = {}) {
  const winnerId = winner?.id || 'urti';
  const evidenceSet = new Set(
    [
      ...(evidences || []).map((e) => (typeof e === 'string' ? e : e?.code || '')),
      ...(telemetry?.normalizedFeatures?.baseCodes || []),
      ...(telemetry?.normalizedFeatures?.featureTokens || [])
    ]
      .filter(Boolean)
      .map((c) => String(c).split('_@_')[0])
  );

  const effectiveEsi = esiLevel ?? cdrs?.estimatedEsiLevel ?? computeClinicalEsiLevel(winner, cdrs);
  const template = PATHOLOGY_ORDER_SETS[winnerId];
  const fallbackSys = {
    cardiovascular: 'ecg_troponin_cath',
    respiratory_pulmonary: 'ctpa_chest_imaging',
    ent_upper_airway: 'targeted_serology_cbc_outpatient',
    neurological_psychiatric: 'neuro_emg_lp_head_ct',
    gastrointestinal_thoracic: 'gi_endoscopy_contrast_ct',
    infectious_immunologic_hematologic: 'targeted_serology_cbc_outpatient'
  };
  const fallbackSysKey = fallbackSys[winner?.organSystem] || 'targeted_serology_cbc_outpatient';
  const legacyFallback = LEGACY_ORDER_SETS[fallbackSysKey] || LEGACY_ORDER_SETS.targeted_serology_cbc_outpatient;

  let resolved = template
    ? {
        workupPathway: template.workupPathway,
        systemOnePathway: template.systemOnePathway,
        orderSetTitle: template.orderSetTitle,
        disposition: template.disposition,
        urgentOrders: [...template.urgentOrders],
        diagnosticWorkup: [...template.diagnosticWorkup],
        therapeutics: [...template.therapeutics],
        returnPrecautions: [...template.returnPrecautions],
        contraindicatedOrAvoid: [...template.contraindicatedOrAvoid]
      }
    : {
        workupPathway: fallbackSysKey,
        systemOnePathway: fallbackSysKey,
        orderSetTitle: legacyFallback.title,
        disposition: legacyFallback.disposition,
        urgentOrders: [],
        diagnosticWorkup: [...legacyFallback.orders],
        therapeutics: [],
        returnPrecautions: ['Return immediately for worsening symptoms, dyspnea, syncope, or hemodynamic instability'],
        contraindicatedOrAvoid: []
      };

  // Dynamic Stable Angina acuity stratification
  if (winnerId === 'stable_angina' && ((cdrs?.heartPathway?.score ?? 0) >= 4 || effectiveEsi <= 2)) {
    resolved.disposition = 'Emergency Department Cardiac Telemetry (HEART >= 4 / High-Risk Rule-Out)';
    resolved.urgentOrders = [
      'STAT 12-Lead ECG (<10 min) and Chewable Aspirin 162–325 mg',
      ...resolved.urgentOrders.filter((o) => !/12-Lead ECG/i.test(o))
    ];
    resolved.diagnosticWorkup = [
      'Serial 0h / 1h High-Sensitivity Cardiac Troponin rule-out prior to stress testing',
      ...resolved.diagnosticWorkup
    ];
  }

  // Dynamic Pericarditis fever / effusion escalation
  if (winnerId === 'pericarditis' && (evidenceSet.has('E_91') || effectiveEsi <= 2)) {
    resolved.disposition = 'Emergency Department Monitored Bay / Inpatient Cardiology (High-Risk Feature: Fever/Effusion)';
  }

  // Dynamic Pneumonia CURB-65 stratification
  if (winnerId === 'pneumonia') {
    const curb = cdrs?.curb65?.score ?? 0;
    if (curb >= 3) {
      resolved.disposition = `ICU / Critical Care Admission (CURB-65 ${curb}/4 · Severe CAP)`;
    } else if (curb >= 2) {
      resolved.disposition = `Inpatient Medical Ward Admission (CURB-65 ${curb}/4 · Moderate CAP)`;
    } else {
      resolved.disposition = `Outpatient / ED Discharge with 48h Follow-Up (CURB-65 ${curb}/4 · Low Risk)`;
    }
  }

  // Acuity & Red-Flag Override 1: Airway obstruction / Stridor (E_194)
  const hasAirwayRedFlag =
    evidenceSet.has('E_194') || (cdrs?.redFlags || []).some((rf) => /stridor|airway obstruction/i.test(rf));
  if (
    hasAirwayRedFlag &&
    winnerId !== 'anaphylaxis' &&
    winnerId !== 'epiglottitis' &&
    winnerId !== 'croup' &&
    winnerId !== 'larygospasm' &&
    winnerId !== 'ebola'
  ) {
    const epiBase = PATHOLOGY_ORDER_SETS.epiglottitis;
    if (BENIGN_ENT_IDS.has(winnerId) || !template) {
      resolved = {
        workupPathway: epiBase.workupPathway,
        systemOnePathway: 'airway_laryngoscopy_abg',
        orderSetTitle: 'Airway Red-Flag Escalation (Stridor) Stabilization Order Set',
        disposition: 'Resuscitation / Airway Standby · ENT & Anesthesia STAT (Stridor Present)',
        urgentOrders: [...epiBase.urgentOrders],
        diagnosticWorkup: [...epiBase.diagnosticWorkup, ...resolved.diagnosticWorkup].slice(0, 5),
        therapeutics: [...epiBase.therapeutics],
        returnPrecautions: [...epiBase.returnPrecautions],
        contraindicatedOrAvoid: [...epiBase.contraindicatedOrAvoid]
      };
    } else {
      const airwayUrgent = 'Keep patient upright; ENT & Anesthesia difficult-airway standby STAT (Stridor Present)';
      const airwayDx = 'Controlled fiberoptic nasolaryngoscopy & continuous pulse oximetry / humidified O2';
      if (!resolved.urgentOrders.some((o) => /nasolaryngoscopy|difficult-airway|ENT & Anesthesia/i.test(o))) {
        resolved.urgentOrders.unshift(airwayUrgent);
      }
      if (!resolved.diagnosticWorkup.some((o) => /nasolaryngoscopy|laryngoscopy/i.test(o))) {
        resolved.diagnosticWorkup.unshift(airwayDx);
      }
      if (!/Airway Standby/i.test(resolved.disposition)) {
        resolved.disposition = `Airway Standby (Stridor Present) · ${resolved.disposition}`;
      }
      if (!/Airway Escalation/i.test(resolved.orderSetTitle)) {
        resolved.orderSetTitle = `${resolved.orderSetTitle} + Airway Escalation`;
      }
      resolved.systemOnePathway = 'airway_laryngoscopy_abg';
    }
  }

  // Acuity & Red-Flag Override 2: Anaphylaxis allergen + airway/angioedema guard
  const hasAnaphylaxisRedFlag = (cdrs?.redFlags || []).some((rf) => /Anaphylaxis/i.test(rf));
  if (
    hasAnaphylaxisRedFlag &&
    winnerId !== 'anaphylaxis' &&
    winnerId !== 'scombroid_food_poisoning'
  ) {
    resolved.urgentOrders.unshift(
      'IM Epinephrine 0.3–0.5 mg (1:1000) anterolateral thigh STAT if acute IgE anaphylaxis cannot be excluded'
    );
    resolved.disposition = 'Resuscitation Bay · Continuous Airway & Hemodynamic Monitoring';
    resolved.systemOnePathway = 'airway_laryngoscopy_abg';
  }

  // Acuity & Red-Flag Override 3: Cardiac ischemia red flag on non-cardiac winner
  const hasIschemicRedFlag =
    (evidenceSet.has('E_14') && evidenceSet.has('E_50')) || (cdrs?.heartPathway?.score ?? 0) >= 4;
  if (hasIschemicRedFlag && !CARDIAC_PATHWAY_IDS.has(resolved.workupPathway)) {
    resolved.urgentOrders.unshift('STAT 12-Lead ECG (<10 min) & Aspirin 162–325 mg evaluation (HEART >= 4 / ACS Rule-Out)');
    resolved.diagnosticWorkup.unshift('Serial 0h / 1h High-Sensitivity Cardiac Troponin I/T');
    if (/Outpatient|Clinic|Self-Care/i.test(resolved.disposition)) {
      resolved.disposition = 'Emergency Department Cardiac Rule-Out · Continuous Telemetry';
    }
  }

  // Acuity & Red-Flag Override 4: High pretest PE red flag on non-PE winner
  if (
    (cdrs?.wellsPe?.score ?? 0) >= 4.5 &&
    winnerId !== 'pulmonary_embolism' &&
    winnerId !== 'anaphylaxis' &&
    winnerId !== 'ebola'
  ) {
    resolved.diagnosticWorkup.unshift('CT Pulmonary Angiography (CTPA) & VTE risk stratification (Wells PE > 4.0)');
    if (/Outpatient|Clinic|Self-Care/i.test(resolved.disposition)) {
      resolved.disposition = 'Emergency Department Acute Bay · VTE / Pulmonary Embolism Rule-Out';
    }
  }

  // Acuity & Red-Flag Override 5: Hemodynamic / Neuro / Bleeding red flags on otherwise ambulatory disposition
  const hasSevereSymptomRedFlag =
    evidenceSet.has('E_159') || evidenceSet.has('E_39') || evidenceSet.has('E_210') || evidenceSet.has('E_45');
  if (hasSevereSymptomRedFlag && /Outpatient|Clinic|Self-Care/i.test(resolved.disposition)) {
    resolved.disposition = 'Emergency Department / Acute Observation · Continuous Monitoring';
    resolved.urgentOrders.unshift('Immediate hemodynamic vital signs, orthostatics, IV access & targeted stabilization');
  }

  const orders = [...resolved.urgentOrders, ...resolved.diagnosticWorkup, ...resolved.therapeutics];
  return {
    ...resolved,
    title: resolved.orderSetTitle,
    orders
  };
}

// Concise clinician-friendly labels for DDXPlus codes so UI chips read like an EHR chart
export const CLINICIAN_SHORT_LABELS = {
  E_91: 'Fever / pyrexia',
  E_94: 'Chills / rigors',
  E_50: 'Profuse diaphoresis',
  E_53: 'Localized pain',
  E_14: 'Chest pain at rest',
  E_13: 'Crescendo angina (<2 wks)',
  E_220: 'Pleuritic pain (worse w/ inspiration)',
  E_33: 'Relieved leaning forward',
  E_217: 'Orthopnea (worse supine)',
  E_67: 'Paroxysmal nocturnal dyspnea',
  E_218: 'Exertional chest pain',
  E_66: 'Dyspnea / shortness of breath',
  E_64: 'Dyspnea on minimal exertion',
  E_155: 'Palpitations / tachycardia',
  E_164: 'Irregularly irregular pulse',
  E_159: 'Syncope / loss of consciousness',
  E_82: 'Presyncope / lightheadedness',
  E_76: 'Vertigo / dizziness',
  E_201: 'Cough',
  E_77: 'Purulent sputum production',
  E_45: 'Hemoptysis (coughing blood)',
  E_203: 'Paroxysmal coughing fits',
  E_202: 'Inspiratory whoop',
  E_166: 'Post-tussive emesis',
  E_214: 'Expiratory wheezing',
  E_194: 'Inspiratory stridor',
  E_212: 'Hoarseness / dysphonia',
  E_190: 'Drooling / sialorrhea',
  E_65: 'Dysphagia / odynophagia',
  E_97: 'Sore throat / pharyngitis',
  E_181: 'Nasal congestion / rhinorrhea',
  E_182: 'Purulent nasal discharge',
  E_103: 'Anosmia / loss of smell',
  E_170: 'Bilateral ocular pruritus',
  E_169: 'Nasal / palatal pruritus',
  E_127: 'Ipsilateral lacrimation / tearing',
  E_74: 'Conjunctival injection / red eye',
  E_173: 'Heartburn / acidity / acid reflux',
  E_215: 'Postprandial worsening',
  E_210: 'Hematemesis (vomiting blood)',
  E_211: 'Forceful recurrent vomiting',
  E_148: 'Nausea',
  E_140: 'Melena (black tarry stools)',
  E_179: 'Hematochezia',
  E_51: 'Acute diarrhea',
  E_188: 'Acholic pale stools / dark urine',
  E_221: 'Pain worse w/ Valsalva / cough',
  E_172: 'Ptosis (eyelid drooping)',
  E_52: 'Binocular diplopia',
  E_63: 'Dysarthria / slurred speech',
  E_90: 'Fatigable muscle weakness',
  E_84: 'Symmetric limb weakness',
  E_93: 'Distal lower-extremity paresthesias',
  E_83: 'Facial nerve weakness / palsy',
  E_205: 'Trismus / lockjaw',
  E_180: 'Oculogyric crisis (upward gaze spasm)',
  E_192: 'Acute torticollis / neck spasm',
  E_168: 'Involuntary tongue protrusion',
  E_15: 'Recent neuroleptic / antipsychotic exposure',
  E_111: 'Sense of impending doom / panic',
  E_171: 'Depersonalization / derealization',
  E_75: 'Choking / suffocation sensation',
  E_42: 'Known allergen / food / sting exposure',
  E_187: 'Dark-fleshed fish ingestion (Scombroid)',
  E_92: 'Acute facial flushing',
  E_129: 'Diffuse rash / urticaria',
  E_151: 'Localized edema / limb or lip swelling',
  E_154: 'Skin / mucosal pallor',
  E_145: 'Heavy menstrual bleeding (menorrhagia)',
  E_89: 'Fatigue / lethargy',
  E_88: 'Severe prostration / bedbound',
  E_144: 'Diffuse myalgias',
  E_9: 'Lymphadenopathy',
  E_206: 'Oral mucosal ulcers',
  E_162: 'Unintentional weight loss',
  E_161: 'Anorexia / loss of appetite',
  E_39: 'Acute confusion / delirium',
  E_178: 'Unexplained bleeding / petechiae',
  E_73: 'Confirmed Filovirus / Ebola contact',
  E_109: 'Prior DVT / Pulmonary Embolism',
  E_110: 'Prolonged immobilization',
  E_196: 'Recent surgery (<4 weeks)',
  E_34: 'Active malignancy',
  E_79: 'Tobacco smoking history',
  E_123: 'History of COPD',
  E_124: 'History of Asthma',
  E_104: 'History of Hypertension',
  E_69: 'History of Diabetes Mellitus',
  E_105: 'History of Dyslipidemia',
  E_106: 'History of Heart Failure (CHF)',
  E_115: 'Unprotected sexual exposure'
};

export function getClinicianLabel(code) {
  const base = String(code || '').split('_@_')[0];
  return CLINICIAN_SHORT_LABELS[base] || EVIDENCES_CATALOG[base]?.label || base;
}

export function normalizeAgeValue(age, fallback = 45) {
  if (age === null || age === undefined || typeof age === 'boolean') return fallback;
  if (typeof age === 'string' && age.trim() === '') return fallback;
  const num = Number(age);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(105, Math.round(num)));
}

export function ageToBucket(age = 42) {
  const a = normalizeAgeValue(age, 42);
  if (a < 5) return 'infant';
  if (a < 18) return 'pediatric';
  if (a < 40) return 'young_adult';
  if (a < 65) return 'middle_aged';
  return 'geriatric';
}

function parseNormalizedEvidenceItem(item, defaultSource = 'chart') {
  if (!item) return null;
  if (typeof item === 'string') {
    const raw = item.trim();
    return raw ? { raw, source: defaultSource, span: null, confidence: null } : null;
  }
  if (typeof item === 'object' && item.code) {
    const raw = String(item.code).trim();
    return raw
      ? {
          raw,
          source: item.source || defaultSource,
          span: item.span ?? null,
          confidence: item.confidence ?? null
        }
      : null;
  }
  return null;
}

const PAIN_CHILD_BASES = new Set(['E_54', 'E_55', 'E_56', 'E_57', 'E_58', 'E_59']);
const RASH_CHILD_BASES = new Set(['E_130', 'E_131', 'E_132', 'E_133', 'E_134', 'E_135', 'E_136']);
const EDEMA_CHILD_BASES = new Set(['E_152']);

/**
 * Normalize structured evidence arrays, pertinent negatives, and System One extractedFindings.
 * Note: `narrative` is accepted for caller compatibility and NEVER parsed via regex or static lexicons.
 */
export function normalizePatientFeatures({
  evidences = [],
  presentCodes = [],
  absentEvidences = [],
  absentCodes = [],
  extractedFindings = null,
  narrative: _ignoredNarrative = '',
  age = 45,
  sex = 'F'
} = {}) {
  const tokenSet = new Set();
  const absentBaseSet = new Set();
  const explicitPresentSet = new Set();
  const clearedScalarBases = new Set();
  const explicitValuedScalarBases = new Set();
  const provenanceByBase = new Map();

  const rawPresentList = [
    ...(Array.isArray(evidences) ? evidences : []),
    ...(Array.isArray(presentCodes) ? presentCodes : [])
  ];
  const rawAbsentList = [
    ...(Array.isArray(absentEvidences) ? absentEvidences : []),
    ...(Array.isArray(absentCodes) ? absentCodes : [])
  ];

  const clearBaseTokens = (base) => {
    const prefix = `${base}_@_`;
    tokenSet.delete(base);
    for (const tok of [...tokenSet]) {
      if (tok.startsWith(prefix)) {
        tokenSet.delete(tok);
      }
    }
    provenanceByBase.delete(base);
  };

  const clearValuedTokens = (base) => {
    const prefix = `${base}_@_`;
    for (const tok of [...tokenSet]) {
      if (tok.startsWith(prefix)) {
        tokenSet.delete(tok);
      }
    }
  };

  const addTokenWithMeta = (ev, metaInfo) => {
    const base = ev.split('_@_')[0];
    if (!base || !EVIDENCES_CATALOG[base]) return false;
    const meta = EVIDENCES_CATALOG[base];
    tokenSet.add(base);
    if (ev.includes('_@_')) {
      if (meta?.dataType === 'C') {
        clearValuedTokens(base);
      }
      const val = String(ev.split('_@_')[1] ?? '').trim();
      const vNum = Number(val);
      const isNumericScale = meta?.dataType === 'C' && Object.keys(meta.values || {}).length === 0;
      if (isNumericScale && val !== '' && Number.isFinite(vNum)) {
        const clamped = Math.max(0, Math.min(10, vNum));
        const bVal = clamped >= 7 ? 'high' : clamped >= 4 ? 'mod' : 'low';
        tokenSet.add(`${base}_@_${bVal}`);
      } else {
        tokenSet.add(ev);
      }
    }
    if (metaInfo && !provenanceByBase.has(base)) {
      provenanceByBase.set(base, metaInfo);
    }
    return true;
  };

  for (const rawAbs of rawAbsentList) {
    const parsed = parseNormalizedEvidenceItem(rawAbs, 'chart');
    if (!parsed) continue;
    const base = parsed.raw.split('_@_')[0];
    if (base && EVIDENCES_CATALOG[base]) {
      absentBaseSet.add(base);
      provenanceByBase.set(base, {
        source: parsed.source,
        span: parsed.span,
        confidence: parsed.confidence
      });
    }
  }

  for (const rawEv of rawPresentList) {
    const parsed = parseNormalizedEvidenceItem(rawEv, 'chart');
    if (!parsed) continue;
    const base = parsed.raw.split('_@_')[0];
    if (!base || !EVIDENCES_CATALOG[base]) continue;
    if (absentBaseSet.has(base)) continue;
    if (
      (PAIN_CHILD_BASES.has(base) && absentBaseSet.has('E_53')) ||
      (RASH_CHILD_BASES.has(base) && absentBaseSet.has('E_129')) ||
      (EDEMA_CHILD_BASES.has(base) && absentBaseSet.has('E_151'))
    ) {
      continue;
    }
    if (parsed.raw === 'E_204_@_V_10') {
      clearBaseTokens('E_204');
      clearedScalarBases.add('E_204');
      explicitPresentSet.add('E_204');
      explicitValuedScalarBases.delete('E_204');
      continue;
    }
    if (clearedScalarBases.has(base)) {
      clearedScalarBases.delete(base);
    }
    explicitPresentSet.add(base);
    if (parsed.raw.includes('_@_') && EVIDENCES_CATALOG[base]?.dataType === 'C') {
      explicitValuedScalarBases.add(base);
    }
    const metaInfo = {
      source: parsed.source,
      span: parsed.span,
      confidence: parsed.confidence
    };
    addTokenWithMeta(parsed.raw, metaInfo);
    if (PAIN_CHILD_BASES.has(base) && !absentBaseSet.has('E_53')) {
      addTokenWithMeta('E_53', metaInfo);
      explicitPresentSet.add('E_53');
    } else if (RASH_CHILD_BASES.has(base) && !absentBaseSet.has('E_129')) {
      addTokenWithMeta('E_129', metaInfo);
      explicitPresentSet.add('E_129');
    } else if (EDEMA_CHILD_BASES.has(base) && !absentBaseSet.has('E_151')) {
      addTokenWithMeta('E_151', metaInfo);
      explicitPresentSet.add('E_151');
    }
  }

  if (extractedFindings) {
    const normalizedExtracted = Array.isArray(extractedFindings)
      ? { present: extractedFindings, absent: [], antecedents: [] }
      : extractedFindings;

    for (const rawAbs of Array.isArray(normalizedExtracted?.absent) ? normalizedExtracted.absent : []) {
      const parsed = parseNormalizedEvidenceItem(rawAbs, 'system_one');
      if (!parsed) continue;
      const base = parsed.raw.split('_@_')[0];
      if (!base || !EVIDENCES_CATALOG[base]) continue;
      if (explicitPresentSet.has(base)) continue;
      absentBaseSet.add(base);
      if (!provenanceByBase.has(base)) {
        provenanceByBase.set(base, {
          source: parsed.source,
          span: parsed.span,
          confidence: parsed.confidence
        });
      }
    }

    const extractedPositives = [
      ...(Array.isArray(normalizedExtracted?.present) ? normalizedExtracted.present : []),
      ...(Array.isArray(normalizedExtracted?.antecedents) ? normalizedExtracted.antecedents : [])
    ];
    for (const rawPos of extractedPositives) {
      const parsed = parseNormalizedEvidenceItem(rawPos, 'system_one');
      if (!parsed) continue;
      const base = parsed.raw.split('_@_')[0];
      if (!base || !EVIDENCES_CATALOG[base]) continue;
      if (absentBaseSet.has(base)) continue;
      if (
        (PAIN_CHILD_BASES.has(base) && absentBaseSet.has('E_53') && !explicitPresentSet.has('E_53')) ||
        (RASH_CHILD_BASES.has(base) && absentBaseSet.has('E_129') && !explicitPresentSet.has('E_129')) ||
        (EDEMA_CHILD_BASES.has(base) && absentBaseSet.has('E_151') && !explicitPresentSet.has('E_151'))
      ) {
        continue;
      }
      if (parsed.raw === 'E_204_@_V_10') {
        if (!explicitPresentSet.has('E_204')) {
          clearBaseTokens('E_204');
          clearedScalarBases.add('E_204');
        }
        continue;
      }
      if (clearedScalarBases.has(base)) continue;
      if (
        parsed.raw.includes('_@_') &&
        EVIDENCES_CATALOG[base]?.dataType === 'C' &&
        explicitValuedScalarBases.has(base)
      ) {
        continue;
      }
      const metaInfo = {
        source: parsed.source,
        span: parsed.span,
        confidence: parsed.confidence
      };
      addTokenWithMeta(parsed.raw, metaInfo);

      if (PAIN_CHILD_BASES.has(base) && !absentBaseSet.has('E_53')) {
        addTokenWithMeta('E_53', metaInfo);
      } else if (RASH_CHILD_BASES.has(base) && !absentBaseSet.has('E_129')) {
        addTokenWithMeta('E_129', metaInfo);
      } else if (EDEMA_CHILD_BASES.has(base) && !absentBaseSet.has('E_151')) {
        addTokenWithMeta('E_151', metaInfo);
      }
    }
  }

  const baseCodes = [...new Set([...tokenSet].map((t) => t.split('_@_')[0]))];
  const activeSymptoms = [];
  const activeAntecedents = [];
  const absentFindings = [];

  for (const code of baseCodes) {
    const meta = EVIDENCES_CATALOG[code];
    if (!meta) continue;
    const details = [...tokenSet]
      .filter((t) => t.startsWith(`${code}_@_` ))
      .map((t) => {
        const val = t.split('_@_')[1];
        return meta.values?.[val] || val;
      });
    const prov = provenanceByBase.get(code);
    const entry = {
      code,
      label: meta.label,
      clinicianLabel: getClinicianLabel(code),
      question: meta.question,
      informationContent: meta.informationContent,
      globalFrequency: meta.globalFrequency,
      details,
      source: prov?.source || 'chart',
      ...(prov?.span != null ? { span: prov.span } : {}),
      ...(prov?.confidence != null ? { confidence: prov.confidence } : {})
    };
    if (meta.isAntecedent) {
      activeAntecedents.push(entry);
    } else {
      activeSymptoms.push(entry);
    }
  }

  for (const code of absentBaseSet) {
    const meta = EVIDENCES_CATALOG[code];
    if (!meta) continue;
    const prov = provenanceByBase.get(code);
    absentFindings.push({
      code,
      label: meta.label,
      clinicianLabel: getClinicianLabel(code),
      question: meta.question,
      informationContent: meta.informationContent,
      isAntecedent: meta.isAntecedent,
      source: prov?.source || 'chart',
      ...(prov?.span != null ? { span: prov.span } : {}),
      ...(prov?.confidence != null ? { confidence: prov.confidence } : {})
    });
  }

  activeSymptoms.sort((a, b) => b.informationContent - a.informationContent);
  activeAntecedents.sort((a, b) => b.informationContent - a.informationContent);
  absentFindings.sort((a, b) => b.informationContent - a.informationContent);

  const normalizedAge = normalizeAgeValue(age, 45);
  return {
    age: normalizedAge,
    ageBucket: ageToBucket(normalizedAge),
    sex: String(sex || 'F').toUpperCase().startsWith('M') ? 'M' : 'F',
    featureTokens: [...tokenSet],
    baseCodes,
    absentCodes: [...absentBaseSet],
    activeSymptoms,
    activeAntecedents,
    absentFindings
  };
}

const CHEST_PAIN_LOC_TOKENS = [
  'E_55_@_V_101', // upper chest
  'E_55_@_V_29',  // lower chest
  'E_55_@_V_55',  // side of the chest(R)
  'E_55_@_V_56',  // side of the chest(L)
  'E_55_@_V_170', // posterior chest wall(R)
  'E_55_@_V_171', // posterior chest wall(L)
  'E_55_@_V_159', // breast(R)
  'E_55_@_V_160'  // breast(L)
];

const LOWER_EXTREMITY_SWELL_TOKENS = new Set([
  'E_152_@_V_23', 'E_152_@_V_24',
  'E_152_@_V_34', 'E_152_@_V_35',
  'E_152_@_V_43', 'E_152_@_V_44',
  'E_152_@_V_47', 'E_152_@_V_48',
  'E_152_@_V_51', 'E_152_@_V_52',
  'E_152_@_V_72', 'E_152_@_V_73',
  'E_152_@_V_92', 'E_152_@_V_93',
  'E_152_@_V_97', 'E_152_@_V_98',
  'E_152_@_V_99', 'E_152_@_V_100',
  'E_152_@_V_105', 'E_152_@_V_106',
  'E_152_@_V_119', 'E_152_@_V_120',
  'E_152_@_V_131', 'E_152_@_V_132',
  'E_152_@_V_133', 'E_152_@_V_134',
  'E_152_@_V_135', 'E_152_@_V_136',
  'E_152_@_V_144', 'E_152_@_V_145',
  'E_152_@_V_149', 'E_152_@_V_150',
  'E_152_@_V_164', 'E_152_@_V_165',
  'E_152_@_V_172', 'E_152_@_V_173'
]);

const RASH_FOLLOWUP_CHILDREN = new Set(['E_130', 'E_131', 'E_132', 'E_133', 'E_134', 'E_135', 'E_136']);
const PAIN_FOLLOWUP_CHILDREN = new Set(['E_54', 'E_55', 'E_56', 'E_57', 'E_58', 'E_59']);
const EDEMA_FOLLOWUP_CHILDREN = new Set(['E_152']);

// Pathognomonic groin/inguinal/scrotal/Valsalva anchors required before Inguinal hernia can rank high
const INGUINAL_HERNIA_ANCHOR_TOKENS = [
  'E_55_@_V_87',  // iliac fossa(R)
  'E_55_@_V_88',  // iliac fossa(L)
  'E_55_@_V_99',  // hip(R) / groin
  'E_55_@_V_100', // hip(L) / groin
  'E_55_@_V_168', // testicle(R)
  'E_55_@_V_169', // testicle(L)
  'E_133_@_V_87', // cutaneous bulge/lesion iliac fossa(R)
  'E_133_@_V_88', // cutaneous bulge/lesion iliac fossa(L)
  'E_135_@_V_12', // raised/swollen inguinal lesion
  'E_129',        // cutaneous lesion / bulge
  'E_221',        // pain worse with Valsalva / cough / lifting
  'E_150'         // obstipation (inability to pass flatus/stool)
];

// Cardiac-ischemia anchors required before ACS (NSTEMI/STEMI, Unstable/Stable Angina) can rank high on sparse inputs
const ACS_CONDITION_IDS = new Set(['possible_nstemi_stemi', 'unstable_angina', 'stable_angina']);
const ACS_CARDIAC_ANCHOR_TOKENS = [
  // Anterior / lateral / precordial / epigastric chest pain (excludes isolated back / thoracic spine / posterior chest wall)
  'E_55_@_V_101', // upper chest
  'E_55_@_V_29',  // lower chest
  'E_55_@_V_55',  // side of the chest(R)
  'E_55_@_V_56',  // side of the chest(L)
  'E_55_@_V_159', // breast(R)
  'E_55_@_V_160', // breast(L)
  'E_55_@_V_197', // epigastric (inferior MI presentation)
  // Classic ischemic radiation (arm, shoulder, jaw, neck)
  'E_57_@_V_30',  // biceps(R)
  'E_57_@_V_31',  // biceps(L)
  'E_57_@_V_163', // under the jaw
  'E_57_@_V_194', // shoulder(R)
  'E_57_@_V_195', // shoulder(L)
  'E_57_@_V_33',  // thyroid cartilage / neck
  // Classic ischemic pain qualities (heavy / crushing / squeezing)
  'E_54_@_V_183', // heavy
  'E_54_@_V_154', // heart-breaking / crushing
  'E_54_@_V_198', // tugging / squeezing
  // Core ischemic symptoms & autonomic / cardiopulmonary features
  'E_14',  // chest pain at rest
  'E_13',  // crescendo exertional intolerance (<2 wks)
  'E_218', // exertional symptoms relieved by rest
  'E_50',  // profuse diaphoresis / sweating
  'E_66',  // dyspnea / shortness of breath
  'E_64',  // dyspnea on minimal exertion
  'E_159', // syncope
  // Major cardiovascular risk factors / CAD history
  'E_104', // hypertension
  'E_69',  // diabetes mellitus
  'E_71',  // hypercholesterolemia
  'E_105', // prior heart attack / angina
  'E_108', // poor circulation / PAD
  'E_225', // premature family history of CVD
  'E_79',  // active smoker
  'E_191'  // former smoker
];

/**
 * Calibrate diagnostic certainty (0..1) so sparse, nonspecific, high-entropy, or
 * anchor-missing presentations never report false 99% certainty (e.g., from raw LLM
 * 1-token option logit softmax) while preserving high certainty on rich, specific cases.
 */
export function calibrateDiagnosticCertainty({
  winner = null,
  rawConfidence = null,
  telemetry = null
} = {}) {
  const distinctBases =
    telemetry?.evidenceSummary?.distinctBaseEvidences ??
    telemetry?.normalizedFeatures?.baseCodes?.length ??
    0;
  const matchedSigCount = winner?.matchedSignature?.length ?? 0;
  const missingAnchor = Boolean(winner?.missingPathognomonicAnchor);
  const entropy = Number(telemetry?.activeInquiry?.differentialEntropyBits ?? 2.0);
  const pQmr = Math.max(0, Math.min(1, Number(winner?.bayesianPosterior ?? 0.25)));
  const pFused = Math.max(0, Math.min(1, Number(winner?.probability ?? pQmr)));

  let blendedBase;
  if (rawConfidence !== null && rawConfidence !== undefined && Number.isFinite(Number(rawConfidence))) {
    const clampedRaw = Math.max(0, Math.min(1, Number(rawConfidence)));
    blendedBase = 0.45 * clampedRaw + 0.35 * pFused + 0.20 * pQmr;
  } else {
    blendedBase = 0.65 * pFused + 0.35 * pQmr;
  }

  let sparseCap = 0.98;
  if (distinctBases <= 0) sparseCap = 0.25;
  else if (distinctBases === 1) sparseCap = 0.38;
  else if (distinctBases === 2) sparseCap = 0.48;
  else if (distinctBases === 3) sparseCap = 0.56;
  else if (distinctBases === 4) sparseCap = matchedSigCount <= 1 ? 0.58 : 0.72;
  else if (distinctBases === 5) sparseCap = matchedSigCount <= 1 ? 0.68 : 0.84;

  const sigCap = matchedSigCount === 0 ? 0.52 : matchedSigCount === 1 ? 0.62 : 0.98;
  const anchorCap = missingAnchor ? 0.45 : 0.98;
  const entropyFactor = Math.max(0.45, Math.min(1.0, 1.0 - 0.28 * Math.max(0, entropy - 1.0)));

  const calibrated = Math.min(blendedBase * entropyFactor, sparseCap, sigCap, anchorCap);
  return Number(Math.max(0.12, Math.min(0.98, calibrated)).toFixed(3));
}

export function resolveClinicalRoutingGate({
  winner = null,
  cdrs = null,
  esiLevel = 3,
  primaryConfidence = 0.5,
  telemetry = null,
  redFlagNoul = 0
} = {}) {
  const distinctBases =
    telemetry?.evidenceSummary?.distinctBaseEvidences ??
    telemetry?.normalizedFeatures?.baseCodes?.length ??
    0;
  const entropy = Number(telemetry?.activeInquiry?.differentialEntropyBits ?? 0);
  const missingAnchor = Boolean(winner?.missingPathognomonicAnchor);

  if (
    esiLevel <= 2 ||
    (winner?.ddxSeverity ?? 4) <= 2 ||
    cdrs?.hasCriticalRedFlag ||
    (Number(redFlagNoul || 0) >= 0.7 && esiLevel <= 3 && distinctBases >= 4 && !missingAnchor)
  ) {
    return 'RED_FLAG_EMERGENCY_ESCALATION';
  }
  if (
    primaryConfidence < 0.65 ||
    entropy > 1.85 ||
    distinctBases <= 3 ||
    missingAnchor
  ) {
    return 'ACTIVE_INQUIRY_REQUIRED';
  }
  return 'AUTO_VERIFIED_DIFFERENTIAL';
}

/**
 * Evaluate Validated Clinical Decision Rules (CDRs) & Emergency Severity Index (ESI v4) in deterministic code:
 * - Modified HEART Pathway (Six et al., 2008)
 * - Wells Pulmonary Embolism Criteria (Wells et al., 2000)
 * - CURB-65 Pneumonia Severity (Lim et al., 2003)
 * - Emergency Red Flag Triggers (ESI v4 Level 1 / Level 2)
 */
export function evaluateClinicalDecisionRules(normalized) {
  const bases = new Set(normalized.baseCodes);
  const tokens = new Set(normalized.featureTokens);
  const age = normalized.age;

  // 1. Modified HEART Pathway (0..7 bedside history + risk factor pre-troponin score)
  const hasChestPain =
    CHEST_PAIN_LOC_TOKENS.some((t) => tokens.has(t)) ||
    bases.has('E_14') ||
    bases.has('E_218') ||
    bases.has('E_13');
  const cvRiskCount = ['E_104', 'E_69', 'E_105', 'E_79', 'E_70', 'E_225', 'E_108'].filter((c) => bases.has(c)).length;
  let heartScore = 0;
  const heartCriteria = [];
  if (hasChestPain) {
    const highSuspicion = bases.has('E_14') || bases.has('E_50') || bases.has('E_13');
    heartScore += highSuspicion ? 2 : 1;
    heartCriteria.push(highSuspicion ? 'Highly suspicious angina (+2)' : 'Moderately suspicious chest pain (+1)');
  }
  if (age >= 65) {
    heartScore += 2;
    heartCriteria.push(`Age ≥ 65 (${age}y, +2)`);
  } else if (age >= 45) {
    heartScore += 1;
    heartCriteria.push(`Age 45–64 (${age}y, +1)`);
  }
  if (cvRiskCount >= 3 || bases.has('E_108')) {
    heartScore += 2;
    heartCriteria.push(`≥3 CV risk factors (${cvRiskCount}, +2)`);
  } else if (cvRiskCount >= 1) {
    heartScore += 1;
    heartCriteria.push(`${cvRiskCount} CV risk factor(s) (+1)`);
  }
  if (bases.has('E_50') || bases.has('E_218')) {
    heartScore += 1;
    heartCriteria.push('Autonomic diaphoresis / exertional component (+1)');
  }

  // 2. Wells Criteria for Pulmonary Embolism
  let wellsPeScore = 0;
  const wellsCriteria = [];
  const e152Tokens = [...tokens].filter((t) => t.startsWith('E_152_@_'));
  const hasLowerExtremityDvtSwelling =
    e152Tokens.length > 0
      ? e152Tokens.some((t) => LOWER_EXTREMITY_SWELL_TOKENS.has(t))
      : bases.has('E_151') && !bases.has('E_42') && !bases.has('E_129');
  if (bases.has('E_109') || hasLowerExtremityDvtSwelling) {
    wellsPeScore += 3.0;
    wellsCriteria.push('Clinical DVT signs or prior DVT/PE (+3.0)');
  }
  if (bases.has('E_196') || bases.has('E_110')) {
    wellsPeScore += 1.5;
    wellsCriteria.push('Recent surgery or immobilization (+1.5)');
  }
  if (bases.has('E_45')) {
    wellsPeScore += 1.0;
    wellsCriteria.push('Hemoptysis (+1.0)');
  }
  if (bases.has('E_34')) {
    wellsPeScore += 1.0;
    wellsCriteria.push('Active malignancy (+1.0)');
  }
  if (bases.has('E_155')) {
    wellsPeScore += 1.5;
    wellsCriteria.push('Tachycardia / palpitations (+1.5)');
  }

  // 3. CURB-65 Pneumonia Severity
  let curb65Score = 0;
  const curbCriteria = [];
  if (bases.has('E_39')) {
    curb65Score += 1;
    curbCriteria.push('Confusion (+1)');
  }
  if (bases.has('E_66') || bases.has('E_64')) {
    curb65Score += 1;
    curbCriteria.push('Respiratory distress / tachypnea (+1)');
  }
  if (bases.has('E_82') || bases.has('E_159')) {
    curb65Score += 1;
    curbCriteria.push('Hemodynamic instability / syncope (+1)');
  }
  if (age >= 65) {
    curb65Score += 1;
    curbCriteria.push(`Age ≥ 65 (${age}y, +1)`);
  }

  // 4. Red Flag Life-Threatening Triggers (ESI Level 1 / Level 2)
  const redFlags = [];
  if (bases.has('E_194')) redFlags.push('Inspiratory stridor (acute upper airway obstruction risk)');
  if (bases.has('E_159')) redFlags.push('Syncope / loss of consciousness (hemodynamic or neurologic instability)');
  if (bases.has('E_210')) redFlags.push('Hematemesis (upper GI hemorrhage or Boerhaave esophageal rupture risk)');
  if (bases.has('E_45')) redFlags.push('Hemoptysis (pulmonary embolism, neoplasm, or cavitary infection risk)');
  if (bases.has('E_14') && bases.has('E_50')) redFlags.push('Rest chest pain with diaphoresis (STEMI / NSTEMI / ACS rule-out)');
  if (bases.has('E_84') && bases.has('E_66')) redFlags.push('Neuromuscular weakness with dyspnea (diaphragmatic / bulbar respiratory risk)');
  const deniedSet = new Set(normalized.absentCodes || []);
  const hasMultiSystemAllergy =
    bases.has('E_151') ||
    (bases.has('E_129') && (bases.has('E_66') || bases.has('E_214') || bases.has('E_194') || bases.has('E_159'))) ||
    ((bases.has('E_66') || bases.has('E_214')) && (bases.has('E_194') || bases.has('E_159')));
  const isPureAsthmaWithDeniedSkinEdema =
    bases.has('E_124') && !bases.has('E_129') && !bases.has('E_151') && !bases.has('E_194') && !bases.has('E_159');
  const hasUndiffAllergicResp =
    (bases.has('E_66') || bases.has('E_214')) &&
    !(deniedSet.has('E_129') && deniedSet.has('E_151')) &&
    !isPureAsthmaWithDeniedSkinEdema;
  if (bases.has('E_42') && (hasMultiSystemAllergy || hasUndiffAllergicResp)) {
    redFlags.push('Allergen exposure with respiratory or angioedema compromise (Anaphylaxis)');
  }
  if (bases.has('E_39')) redFlags.push('Acute confusion / altered mental status');

  return {
    heartPathway: {
      score: heartScore,
      maxScore: 7,
      tier: heartScore >= 4 ? 'HIGH_RISK_ACS' : heartScore >= 2 ? 'MODERATE_RISK' : 'LOW_RISK',
      recommendation:
        heartScore >= 4
          ? 'High MACE risk · STAT ECG, serial 0h/1h hs-Troponin, telemetry & cardiology consult'
          : heartScore >= 2
            ? 'Moderate risk · Serial hs-Troponin & observation pathway'
            : 'Low pre-test ACS risk · Evaluate non-coronary causes if troponin/ECG negative',
      matchedCriteria: heartCriteria
    },
    wellsPe: {
      score: wellsPeScore,
      tier: wellsPeScore >= 4.5 ? 'PE_LIKELY' : wellsPeScore >= 2.0 ? 'MODERATE_PRETEST' : 'PE_UNLIKELY',
      recommendation:
        wellsPeScore >= 4.5
          ? 'PE Likely (>4 pts) · Proceed directly to CT Pulmonary Angiography (CTPA)'
          : wellsPeScore >= 2.0
            ? 'Moderate pretest probability · Order high-sensitivity age-adjusted D-dimer'
            : 'PE Unlikely · Apply PERC rule or D-dimer only if clinically indicated',
      matchedCriteria: wellsCriteria
    },
    curb65: {
      score: curb65Score,
      maxScore: 4,
      tier: curb65Score >= 3 ? 'SEVERE_INPATIENT_ICU' : curb65Score >= 2 ? 'INPATIENT_WARD' : 'OUTPATIENT_CANDIDATE',
      recommendation:
        curb65Score >= 3
          ? 'Severe CAP risk · Inpatient admission; consider ICU if respiratory/hemodynamic support needed'
          : curb65Score >= 2
            ? 'Moderate severity · Short-stay inpatient or supervised hospital observation'
            : 'Low mortality risk · Outpatient oral antimicrobial therapy if applicable',
      matchedCriteria: curbCriteria
    },
    redFlags,
    hasCriticalRedFlag: redFlags.length > 0
  };
}

/**
 * Score all 49 DDXPlus pathologies using 4 scientific methods + explicit Negative Likelihood Ratios (LR-) for Pertinent Negatives:
 * 1. QMR-DT Bipartite Bayesian Network + Absent-Core Penalty + Leakage Penalty (Shwe et al., 1991)
 * 2. Phrank Information-Content (IC) Weighted Phenotype Similarity (Jagadeesh et al., 2019)
 * 3. Bernoulli/Multinomial Naive Bayes (Fansi Tchango et al., NeurIPS 2022 baseline)
 * 4. Unweighted Symptom Jaccard Overlap
 */
export function scoreAllPathologies(normalized, options = {}) {
  const { featureTokens, baseCodes, absentCodes = [], ageBucket, sex } = normalized;
  const seenTokens = new Set(featureTokens);
  const seenBases = new Set(baseCodes);
  const deniedBases = new Set(absentCodes);
  const completeness = options.completeness ?? Math.min(1.0, Math.max(0.35, seenBases.size / 10));

  const rawRows = [];
  for (const cond of CONDITIONS_CATALOG) {
    const allowedBases = new Set([...cond.allowedSymptoms, ...cond.allowedAntecedents]);
    const matchedSignature = [];
    const missingSignature = [];
    const deniedSignature = [];

    // 1. Jaccard Overlap
    let interCount = 0;
    for (const b of seenBases) {
      if (allowedBases.has(b)) interCount += 1;
    }
    const unionCount = new Set([...seenBases, ...allowedBases]).size || 1;
    const jaccardScore = interCount / unionCount;

    // 2. Phrank Information Content (IC) Weighted Similarity
    let phrankIcScore = 0;
    let totalMatchedIc = 0;
    for (const tok of seenTokens) {
      const ic = DDXPLUS_KB.compoundFeatureIc[tok] ?? EVIDENCES_CATALOG[tok]?.informationContent ?? 2.0;
      const pFd = cond.featureProbs[tok] ?? 0;
      if (pFd > 0) {
        phrankIcScore += ic * pFd;
        if (!tok.includes('_@_')) totalMatchedIc += ic;
      }
    }

    // 3. Naive Bayes Log-Posterior (Prior + Demographic + Positive Evidence LRs)
    let logNb = Math.log(cond.prior || 1 / 49);
    logNb += Math.log(cond.ageDistribution?.[ageBucket] ?? 0.2);
    logNb += Math.log(cond.sexDistribution?.[sex] ?? 0.5);

    // Dampen stacked multi-value sub-tokens from the same base evidence (e.g., 4 spine E_55 sites)
    const subTokenCounts = new Map();
    for (const tok of seenTokens) {
      if (tok.includes('_@_')) {
        const base = tok.split('_@_')[0];
        subTokenCounts.set(base, (subTokenCounts.get(base) || 0) + 1);
      }
    }

    const floorProb = 0.00035;
    for (const tok of seenTokens) {
      const pFd = cond.featureProbs[tok] ?? floorProb;
      const weight = tok.includes('_@_')
        ? 1 / Math.sqrt(subTokenCounts.get(tok.split('_@_')[0]) || 1)
        : 1;
      logNb += weight * Math.log(pFd);
    }

    // 4. QMR-DT Full Score (Adds Impossible-Evidence Leakage Penalty + Explicit Pertinent Negative LR- + Absent-Core Penalty)
    let logQmr = logNb;

    // Realistic epidemiological & pathognomonic specificity guards on sparse inputs
    let missingPathognomonicAnchor = false;
    if (seenBases.size <= 6 && !seenBases.has('E_204')) {
      if (cond.id === 'chagas') logQmr -= 3.2;
      if (cond.id === 'ebola') logQmr -= 2.4;
    }
    if (
      cond.id === 'hiv_initial_infection' &&
      seenBases.size <= 4 &&
      !seenBases.has('E_91') &&
      !seenBases.has('E_129') &&
      !seenBases.has('E_148')
    ) {
      logQmr -= 2.2;
    }
    if (cond.id === 'inguinal_hernia') {
      const hasInguinalAnchor = INGUINAL_HERNIA_ANCHOR_TOKENS.some((tok) => seenTokens.has(tok));
      if (!hasInguinalAnchor) {
        missingPathognomonicAnchor = true;
        logQmr -= 9.5;
      }
    }
    if (ACS_CONDITION_IDS.has(cond.id)) {
      const hasAcsAnchor = ACS_CARDIAC_ANCHOR_TOKENS.some((tok) => seenTokens.has(tok));
      if (!hasAcsAnchor) {
        missingPathognomonicAnchor = true;
        logQmr -= 7.5;
      }
    }
    if (seenBases.size <= 5 && seenBases.has('E_30')) {
      if (cond.id === 'gerd') logQmr += 1.8;
      if (cond.id === 'pancreatic_neoplasm') logQmr += 1.6;
    }
    let impossibleCount = 0;
    for (const b of seenBases) {
      if (!allowedBases.has(b)) {
        impossibleCount += 1;
        logQmr -= 1.8;
      }
    }

    // Apply explicit Pertinent Negatives (LR- = (1 - P(e|D)) / (1 - P(e|not D))) when clinician marks [- Denies]
    for (const negCode of deniedBases) {
      const evMetaNeg = EVIDENCES_CATALOG[negCode];
      const negValKeys = evMetaNeg?.values ? Object.keys(evMetaNeg.values) : [];
      const isBinaryYnCategorical =
        evMetaNeg?.dataType === 'C' &&
        negValKeys.length === 2 &&
        negValKeys.includes('V_12') &&
        negValKeys.includes('V_10');
      const pEd = isBinaryYnCategorical
        ? (cond.featureProbs[`${negCode}_@_V_12`] ?? 0)
        : (cond.featureProbs[negCode] ?? 0);
      if (pEd > 0.05) {
        const pGlobal = Math.min(0.9, Math.max(0.01, EVIDENCES_CATALOG[negCode]?.globalFrequency ?? 0.08));
        const lrMinus = Math.max(0.04, (1.0 - Math.min(0.96, pEd)) / Math.max(0.1, 1.0 - pGlobal));
        logQmr += 1.35 * Math.log(lrMinus);
        phrankIcScore = Math.max(0, phrankIcScore - pEd * 1.2);
      }
    }

    // Check signature findings for display and pertinent negative / missing tracking
    for (const sig of cond.signatureFindings) {
      const enrichedSig = {
        ...sig,
        clinicianLabel: getClinicianLabel(sig.code)
      };
      if (seenBases.has(sig.code)) {
        matchedSignature.push(enrichedSig);
      } else if (deniedBases.has(sig.code)) {
        deniedSignature.push(enrichedSig);
      } else {
        missingSignature.push(enrichedSig);
      }
    }

    const absentCoreWeight = Math.max(0, Math.min(1, (completeness - 0.45) / 0.45));
    if (absentCoreWeight > 0) {
      for (const [fKey, pFd] of Object.entries(cond.featureProbs)) {
        if (!fKey.includes('_@_') && !seenTokens.has(fKey) && !deniedBases.has(fKey) && pFd > 0.35) {
          logQmr += absentCoreWeight * Math.log(1.0 - Math.min(0.95, pFd));
        }
      }
    }

    rawRows.push({
      id: cond.id,
      name: cond.name,
      icd10: cond.icd10,
      ddxSeverity: cond.ddxSeverity,
      organSystem: cond.organSystem,
      organSystemLabel: cond.organSystemLabel,
      clinicalPearl: cond.clinicalPearl,
      jaccardScore: Number(jaccardScore.toFixed(4)),
      phrankIcScore: Number(phrankIcScore.toFixed(4)),
      totalMatchedIc: Number(totalMatchedIc.toFixed(2)),
      logNb: Number(logNb.toFixed(4)),
      logQmr: Number(logQmr.toFixed(4)),
      matchedBaseCount: interCount,
      impossibleCount,
      missingPathognomonicAnchor,
      matchedSignature: matchedSignature.slice(0, 5),
      missingSignature: missingSignature.slice(0, 4),
      deniedSignature: deniedSignature.slice(0, 4)
    });
  }

  // Calibrated Softmax over QMR-DT Log-Odds (softer temperature on sparse 1-3 finding inputs to prevent false overconfidence)
  const tau = seenBases.size <= 2 ? 4.2 : seenBases.size === 3 ? 3.2 : 2.4;
  const maxLogQmr = Math.max(...rawRows.map((r) => r.logQmr));
  const exps = rawRows.map((r) => Math.exp((r.logQmr - maxLogQmr) / tau));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;

  rawRows.forEach((r, idx) => {
    r.bayesianPosterior = Number((exps[idx] / sumExp).toFixed(4));
  });

  // Compute Organ System Family posteriors by summing member pathology posteriors
  const organPosteriors = {};
  for (const sysKey of Object.keys(ORGAN_SYSTEM_FAMILIES)) {
    organPosteriors[sysKey] = 0;
  }
  for (const r of rawRows) {
    organPosteriors[r.organSystem] = Number(((organPosteriors[r.organSystem] || 0) + r.bayesianPosterior).toFixed(4));
  }

  rawRows.forEach((r) => {
    r.organSystemProbability = Number((organPosteriors[r.organSystem] || 0.05).toFixed(4));
    r.hierarchicalBeamScore = Number(Math.sqrt(Math.max(0, r.bayesianPosterior * r.organSystemProbability)).toFixed(4));
  });

  const rankedByQmr = [...rawRows].sort((a, b) => b.logQmr - a.logQmr);

  // Compute Sequential Value of Information (VOI / Expected Entropy Reduction) for unasked symptoms
  const topCandidates = rankedByQmr.slice(0, 6);
  const topNormSum = topCandidates.reduce((s, c) => s + c.bayesianPosterior, 0) || 1;
  const topProbs = topCandidates.map((c) => c.bayesianPosterior / topNormSum);
  const currentEntropy = -topProbs.reduce((s, p) => (p > 1e-6 ? s + p * Math.log2(p) : s), 0);

  const candidateNextQuestions = [];
  const candidateCodes = new Set();
  const unvaluedChartedCodes = new Set();
  const hasActiveRash = seenBases.has('E_129') && !deniedBases.has('E_129');
  const hasActivePain = seenBases.has('E_53') && !deniedBases.has('E_53');
  const hasActiveEdema = seenBases.has('E_151') && !deniedBases.has('E_151');
  const hasValuedToken = (code) => {
    const prefix = `${code}_@_`;
    for (const tok of seenTokens) {
      if (tok.startsWith(prefix)) return true;
    }
    return false;
  };

  for (const c of topCandidates) {
    const condObj = CONDITION_BY_ID.get(c.id);
    for (const sCode of condObj?.allowedSymptoms || []) {
      if (deniedBases.has(sCode) || sCode === 'E_53' || sCode === 'E_55') {
        continue;
      }
      if (RASH_FOLLOWUP_CHILDREN.has(sCode) && !hasActiveRash) continue;
      if (PAIN_FOLLOWUP_CHILDREN.has(sCode) && !hasActivePain) continue;
      if (EDEMA_FOLLOWUP_CHILDREN.has(sCode) && !hasActiveEdema) continue;
      const evMetaCheck = EVIDENCES_CATALOG[sCode];
      const isUnvaluedMultiOrCat =
        seenBases.has(sCode) &&
        (evMetaCheck?.dataType === 'C' || evMetaCheck?.dataType === 'M') &&
        !hasValuedToken(sCode);
      if (seenBases.has(sCode) && !isUnvaluedMultiOrCat) {
        continue;
      }
      if (isUnvaluedMultiOrCat) {
        unvaluedChartedCodes.add(sCode);
      }
      candidateCodes.add(sCode);
    }
  }
  for (const sCode of seenBases) {
    if (deniedBases.has(sCode) || sCode === 'E_53' || sCode === 'E_55' || sCode === 'E_204') continue;
    if (RASH_FOLLOWUP_CHILDREN.has(sCode) && !hasActiveRash) continue;
    if (PAIN_FOLLOWUP_CHILDREN.has(sCode) && !hasActivePain) continue;
    if (EDEMA_FOLLOWUP_CHILDREN.has(sCode) && !hasActiveEdema) continue;
    const evMetaCheck = EVIDENCES_CATALOG[sCode];
    if (
      evMetaCheck &&
      !evMetaCheck.isAntecedent &&
      (evMetaCheck.dataType === 'C' || evMetaCheck.dataType === 'M') &&
      !hasValuedToken(sCode)
    ) {
      unvaluedChartedCodes.add(sCode);
      candidateCodes.add(sCode);
    }
  }

  for (const code of candidateCodes) {
    const evMeta = EVIDENCES_CATALOG[code];
    if (!evMeta) continue;

    if (evMeta.dataType === 'M' || evMeta.dataType === 'C') {
      const subKeySet = new Set();
      for (const c of topCandidates) {
        const condObj = CONDITION_BY_ID.get(c.id);
        for (const k of Object.keys(condObj?.featureProbs || {})) {
          if (k.startsWith(`${code}_@_`)) {
            const vPart = k.slice(code.length + 3);
            if (vPart !== 'V_11' && vPart !== 'V_123') subKeySet.add(k);
          }
        }
      }

      let bestIg = 0;
      let bestMaxP = 0;
      let bestTargetDisease = topCandidates[0]?.name || '';
      const subKeyWeights = new Map();

      for (const subKey of subKeySet) {
        const pSubGivenD = topCandidates.map((c) => {
          const condObj = CONDITION_BY_ID.get(c.id);
          return Math.min(0.95, Math.max(0.02, condObj?.featureProbs?.[subKey] ?? 0.02));
        });
        const pSub = topProbs.reduce((s, p, i) => s + p * pSubGivenD[i], 0);
        const pNotSub = 1 - pSub;
        subKeyWeights.set(subKey, pSub);
        if (pSub < 0.04 || pNotSub < 0.04) continue;

        const postYes = topProbs.map((p, i) => (p * pSubGivenD[i]) / pSub);
        const postNo = topProbs.map((p, i) => (p * (1 - pSubGivenD[i])) / pNotSub);
        const hYes = -postYes.reduce((s, p) => (p > 1e-6 ? s + p * Math.log2(p) : s), 0);
        const hNo = -postNo.reduce((s, p) => (p > 1e-6 ? s + p * Math.log2(p) : s), 0);
        const ig = Math.max(0, currentEntropy - (pSub * hYes + pNotSub * hNo));

        if (ig > bestIg) {
          bestIg = ig;
          let localMax = -1;
          topCandidates.forEach((c, i) => {
            if (pSubGivenD[i] > localMax) {
              localMax = pSubGivenD[i];
              bestTargetDisease = c.name;
            }
          });
          bestMaxP = localMax;
        }
      }

      const needsValue = unvaluedChartedCodes.has(code);
      if (bestIg <= 0.001 && !needsValue) continue;

      const valueKeys = Object.keys(evMeta.values || {});
      let inputKind = 'multi_choice';
      let choices = [];
      let scaleMin;
      let scaleMax;

      if (evMeta.dataType === 'C' && valueKeys.length === 0) {
        inputKind = 'ordinal_scale';
        scaleMin = 0;
        scaleMax = 10;
        choices = [
          { code: `${code}_@_2`, label: 'Mild / Low (2/10)', vCode: '2' },
          { code: `${code}_@_5`, label: 'Moderate (5/10)', vCode: '5' },
          { code: `${code}_@_8`, label: 'Severe / High (8/10)', vCode: '8' }
        ];
      } else if (evMeta.dataType === 'C') {
        inputKind = 'categorical';
        if (valueKeys.includes('V_12') && valueKeys.includes('V_10') && valueKeys.length === 2) {
          choices = [
            { code: `${code}_@_V_12`, label: 'Yes', vCode: 'V_12' },
            { code: `${code}_@_V_10`, label: 'No', vCode: 'V_10' }
          ];
        } else {
          choices = valueKeys
            .filter((v) => v !== 'V_11' && v !== 'V_123')
            .sort((a, b) => (subKeyWeights.get(`${code}_@_${b}`) ?? 0) - (subKeyWeights.get(`${code}_@_${a}`) ?? 0))
            .map((vCode) => ({
              code: `${code}_@_${vCode}`,
              label: evMeta.values[vCode] || vCode,
              vCode
            }));
        }
      } else {
        inputKind = 'multi_choice';
        choices = [...subKeyWeights.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([subKey]) => {
            const vCode = subKey.slice(code.length + 3);
            return {
              code: subKey,
              label: evMeta.values?.[vCode] || vCode,
              vCode
            };
          });
      }

      candidateNextQuestions.push({
        code,
        dataType: evMeta.dataType,
        inputKind,
        ...(needsValue ? { needsValue: true } : {}),
        ...(scaleMin !== undefined ? { scaleMin, scaleMax } : {}),
        choices,
        label: evMeta.label,
        clinicianLabel: getClinicianLabel(code),
        question: evMeta.question,
        informationGainBits: Number(bestIg.toFixed(4)),
        informationContent: evMeta.informationContent,
        discriminatesFor: bestTargetDisease,
        sensitivityInTarget: Number(bestMaxP.toFixed(2))
      });
      continue;
    }

    const pYesGivenD = topCandidates.map((c) => {
      const condObj = CONDITION_BY_ID.get(c.id);
      return Math.min(0.95, Math.max(0.03, condObj?.featureProbs?.[code] ?? 0.03));
    });
    const pYes = topProbs.reduce((s, p, i) => s + p * pYesGivenD[i], 0);
    const pNo = 1 - pYes;
    if (pYes < 0.04 || pNo < 0.04) continue;

    const postYes = topProbs.map((p, i) => (p * pYesGivenD[i]) / pYes);
    const postNo = topProbs.map((p, i) => (p * (1 - pYesGivenD[i])) / pNo);
    const hYes = -postYes.reduce((s, p) => (p > 1e-6 ? s + p * Math.log2(p) : s), 0);
    const hNo = -postNo.reduce((s, p) => (p > 1e-6 ? s + p * Math.log2(p) : s), 0);
    const infoGainBits = Math.max(0, currentEntropy - (pYes * hYes + pNo * hNo));

    let maxP = -1;
    let targetDisease = topCandidates[0]?.name || '';
    topCandidates.forEach((c, i) => {
      if (pYesGivenD[i] > maxP) {
        maxP = pYesGivenD[i];
        targetDisease = c.name;
      }
    });

    candidateNextQuestions.push({
      code,
      dataType: evMeta.dataType || 'B',
      inputKind: 'binary',
      choices: [],
      label: evMeta.label,
      clinicianLabel: getClinicianLabel(code),
      question: evMeta.question,
      informationGainBits: Number(infoGainBits.toFixed(4)),
      informationContent: evMeta.informationContent,
      discriminatesFor: targetDisease,
      sensitivityInTarget: Number(maxP.toFixed(2))
    });
  }

  candidateNextQuestions.sort(
    (a, b) => Number(Boolean(b.needsValue)) - Number(Boolean(a.needsValue)) || b.informationGainBits - a.informationGainBits
  );

  return {
    rankedByQmr,
    shortlistTop12: rankedByQmr.slice(0, 12),
    organPosteriors,
    currentEntropyBits: Number(currentEntropy.toFixed(3)),
    nextBestQuestions: candidateNextQuestions.slice(0, 6)
  };
}

/**
 * Full deterministic clinical telemetry extraction from a patient encounter or symptom selection.
 */
export function analyzePatientEncounter(input = {}) {
  const normalized = normalizePatientFeatures(input);
  const cdrs = evaluateClinicalDecisionRules(normalized);
  const scoring = scoreAllPathologies(normalized, { completeness: input.completeness });
  const topWinner = scoring.shortlistTop12[0];

  // Determine ESI Triage Acuity Level (1..5)
  const esiLevel = computeClinicalEsiLevel(topWinner, cdrs);

  return {
    patientDemographics: {
      age: normalized.age,
      ageBucket: normalized.ageBucket,
      sex: normalized.sex
    },
    evidenceSummary: {
      totalEvidenceTokens: normalized.featureTokens.length,
      distinctBaseEvidences: normalized.baseCodes.length,
      activeSymptomCount: normalized.activeSymptoms.length,
      activeAntecedentCount: normalized.activeAntecedents.length,
      absentFindingCount: normalized.absentFindings.length,
      topInformationContentFindings: normalized.activeSymptoms.slice(0, 8),
      activeAntecedents: normalized.activeAntecedents.slice(0, 6),
      absentFindings: normalized.absentFindings.slice(0, 8),
      allActiveSymptoms: normalized.activeSymptoms,
      allActiveAntecedents: normalized.activeAntecedents,
      allAbsentFindings: normalized.absentFindings
    },
    normalizedFeatures: {
      featureTokens: normalized.featureTokens,
      absentCodes: normalized.absentCodes,
      baseCodes: normalized.baseCodes
    },
    clinicalDecisionRules: {
      ...cdrs,
      estimatedEsiLevel: esiLevel
    },
    organSystemPosteriors: scoring.organPosteriors,
    differentialShortlist: scoring.shortlistTop12,
    allPathologyScores: scoring.rankedByQmr,
    activeInquiry: {
      differentialEntropyBits: scoring.currentEntropyBits,
      nextBestQuestions: scoring.nextBestQuestions
    }
  };
}

export function matchSymptoms(input = {}) {
  const res = analyzePatientEncounter(input);
  return {
    ...res,
    topPrediction: {
      ...res.differentialShortlist[0],
      probability: res.differentialShortlist[0]?.bayesianPosterior ?? 0
    },
    cdr: {
      heart: res.clinicalDecisionRules.heartPathway,
      wellsPE: res.clinicalDecisionRules.wellsPe,
      curb65: res.clinicalDecisionRules.curb65,
      esiLevel: res.clinicalDecisionRules.estimatedEsiLevel,
      redFlags: res.clinicalDecisionRules.redFlags
    },
    activeInquiry: res.activeInquiry.nextBestQuestions
  };
}
