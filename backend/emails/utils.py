# ==========================================
# SECTION: Imports
# ==========================================

import os
from string import Template

# ==========================================
# SECTION: Konfigurasi & Konstanta
# ==========================================

_LOGO_PATH = 'frontend/assets/img/LOGO.png'
_TEMPLATES_DIR = os.path.dirname(__file__)

# ==========================================
# SECTION: Helper Functions
# ==========================================

# MELAMPIRKAN LOGO SEBAGAI INLINE IMAGE PADA EMAIL
# Alur   : 1. membuka file LOGO.png dari _LOGO_PATH
#          2. melampirkan file ke flask_mail Message sebagai inline image dengan Content-ID logo_cid.              
# Output : logo terlampir pada msg, siap dirujuk di HTML email lewat cid:logo_cid.
# Guna   : admin/auth.py, identitas/hapus_data.py, informasi/contact.py, survei/pengisian.py.
def attach_logo(msg):
    with open(_LOGO_PATH, 'rb') as logo_file:
        msg.attach('LOGO.png', 'image/png', logo_file.read(), 'inline', {'Content-ID': '<logo_cid>'})

# MERENDER TEMPLATE EMAIL HTML DENGAN SUBSTITUSI VARIABEL
# Alur   : 1. membaca file HTML template_name dari folder backend/emails/.
#          2. mensubstitusi placeholder $variable pada template dengan nilai dari context menggunakan string.Template.
# Output : string HTML hasil substitusi, siap dipakai sebagai isi email.
# Guna   : admin/auth.py, identitas/hapus_data.py, informasi/contact.py, survei/pengisian.py.
def render_email_template(template_name, **context):
    path = os.path.join(_TEMPLATES_DIR, template_name)
    with open(path, encoding='utf-8') as f:
        template = Template(f.read())
    return template.substitute(**context)