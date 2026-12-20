# RAG Lab

A beginner workshop for Abbès Laghrour University in Khenchela. This is an independent teaching project. Students learn how to turn a PDF into searchable passages and check a chatbot's answers against the original document.

**[Register for the workshop](https://khenchela-rag-lab.vercel.app/#register)** with your full name and email address. Your instructor reviews each request. If selected, you’ll receive an individual email with a username and a temporary password. Check your spam folder too.

**[Sign in to the workshop](https://khenchela-rag-lab.vercel.app/)** within seven days of your invitation and choose a new password. Choose a lesson and click **Open in Colab**. Sign in to Google there and choose **File → Save a copy in Drive** to keep your work. Use **Shift + Enter** to run each step. The workshop and Google have separate sign-ins.

## Lesson plan

| Lesson | Time | What you will do |
| --- | --- | --- |
| [1 · Call an LLM](public/lessons/01-Call-an-LLM.ipynb) | 10 min | Make a request to NVIDIA and read the response. |
| [2 · Split a PDF](public/lessons/02-Split-a-PDF.ipynb) | 12 min | Keep the page number as you split each page into passages. |
| [3 · Search with FAISS](public/lessons/03-Search-with-FAISS.ipynb) | 13 min | Encode the passages with MiniLM and find the closest ones. |
| [4 · Answer with evidence](public/lessons/04-Answer-with-Sources.ipynb) | 10 min | Ask a model to use the selected passages and check its citations. |
| [5 · Build a chatbot](public/05-Python-Chat.ipynb) | 15 min | Ask questions in Python and verify each reply against the PDF. |

Each notebook runs independently. Lessons 2–4 download the [workshop handbook](public/Abbes-Laghrour-Handbook.pdf) in Colab. Lesson 5 uses an upload box. For a 15-minute final project use the [project brief](public/Project-Brief.pdf) and [standalone app](public/Final-App.zip). The handbook links to its university sources. The exercises draw on the [NVIDIA RAG course](https://github.com/phanipaladugula/Building-RAG-Agents-with-LLMs-NVIDIA).

Use public PDFs with selectable English text. A blank NVIDIA key enables practice without live generation. With an API key, NVIDIA receives the question and selected excerpts. Never save a key in code, a shared notebook or the login form.

## Chat without Gradio

Choose **Launch Streamlit** under **Workshop tools** on the student dashboard to open [the online app](https://khenchela-rag-chat.vercel.app/) in a new tab. Both PDFs are ready to search. No installation or additional sign-in is needed. A blank API key gives you quotes and page numbers.

Use public PDFs only. Uploaded documents go to the app server. Select up to three small PDFs with selectable text (3 MB and 40 pages per file, up to 150 chunks each). An optional NVIDIA key passes through the server to NVIDIA with your questions and selected passages. The app is public and sessions are temporary. Save your findings as you work. After a reconnect you may have to upload your files again.

Choose **Search locally by keyword** on the student dashboard. This word search runs entirely in your browser. It starts with the handbook or you can choose another PDF with selectable text. Read the page number and compare the quoted words with the source.

Open [Python chat in Colab](https://colab.research.google.com/github/djalilldjo/abbes-laghrour-rag-workshop/blob/main/public/05-Python-Chat.ipynb). Run the cells in order. Leave the key blank for local quotes, use the handbook in step 11 and ask questions in step 12. Type **stop** to finish.

For an optional desktop copy, [download Streamlit and both PDFs](https://khenchela-rag-lab.vercel.app/Streamlit-App.zip). Extract the entire streamlit_app folder, keep both PDFs next to app.py, and open Start-Windows.cmd on Windows. If the handbook is missing, use Add PDFs in the sidebar. Other systems can follow the included README. The app runs locally and requires Python.

For buttons inside the notebook, use [inline chat in Colab](https://colab.research.google.com/github/djalilldjo/abbes-laghrour-rag-workshop/blob/main/public/05-Inline-Chat.ipynb). The ipywidgets interface runs in the notebook with MiniLM, FAISS and optional NVIDIA generation. It needs no Gradio password. Complete one version for lesson 5.

## Workshop certificates

Select **Settings** as an administrator. Enter the workshop title, university, laboratory, authorized logos and up to two signer names and positions. Check the preview and save. Logos must be JPG or PNG files up to 5 MB. Changes apply to the next download of any certificate. The signature lines show printed names and positions. The portal does not create digital signatures.

Give students full names through Excel, the individual account form or **Edit name**. Accounts without full names use their usernames. Completing five lessons submits a request for instructor approval. Open **Review certificates**, filter by **Awaiting approval**, check each student’s work and choose **Approve** or **Decline**. The student clicks **Check approval** and can download the PDF only after approval. The PDF includes the approval date and a unique reference. Students can download an approved certificate again to get its QR code. Scanning or tapping the code opens the public verification page on the issuing site. Anyone holding the code sees the current name and number while approved. Unknown codes, disabled or deleted accounts, incomplete checklists and withdrawn approvals show “Not approved” without student information. A later approval creates a new certificate number. The Settings preview uses a sample code.

The QR link is encrypted with a separate key derived from the workshop signing key. Keep that signing key stable. Changing it invalidates old verification links. Use the hosted site to issue certificates for students. Local tests use temporary keys and localhost links.

Completion is self-reported. The portal does not grade Colab code or verify attendance. Each student’s checklist is private to their account. Prior local progress is migrated on first use if it is still available.

## Instructor workflow

### Review student registrations

1. Open **Review registrations** and choose **Copy registration link**. Students submit one request per email address. You can collect requests before connecting Gmail.
2. Choose **Connect Gmail**. Use a dedicated workshop account with 2-Step Verification and a [Google app password](https://myaccount.google.com/apppasswords). Some Workspace accounts [restrict app passwords](https://support.google.com/accounts/answer/185833?hl=en). Use **Verify and save** to authenticate without sending an email. Keep the app password private.
3. Check the full names and email addresses. Select individual students or filter the list and choose **Select all shown**. Changing the filter clears previous selections. Confirm **Approve and email** and keep the window open. Each selected student gets a separate message. Unselected requests stay pending.
4. **Sent** means Gmail accepted the email. Check the sender inbox for bounces. For a failed or expired invitation, select the student again and retry. If a send is interrupted, refresh after two minutes. For an active account, use **Reset password** and share the replacement privately.
5. **Remove** discards an unapproved request without notifying the applicant. Deleting a student from the roster also removes their registration. Workshop admission and certificate approval are separate decisions.

The private roster stores the registration and the account together. Only a password hash remains after an invitation. The Gmail app password is encrypted with a key derived from the server signing key. Reconnect Gmail after rotating that key or restarting the local development server. To stop sending, disconnect Gmail in the dashboard and revoke the app password in Google. If you fork the portal, change the sign-in URL in `lib/mailer.js` before inviting anyone.

### Other ways to add students

In the [optional Gradio lesson](public/lessons/05-Build-a-Chatbot.ipynb), the temporary link uses the username `student` and the password chosen in the last cell. A blank NVIDIA key means the chat shows a quote from the PDF. For generated replies, enter a key in step 2. Start with the reading-room question on page 2. The Friday closing time and the football winner are deliberately missing from the handbook.

**Import a class from Excel**

Choose **Import Excel** and download the [blank template](public/Student-Roster.xlsx). Enter one full name per row below the header. The first visible tab should be the first worksheet. Use an unprotected `.xlsx` workbook up to 5 MB with up to 1,000 names. The importer also reads separate first and last name columns, including French or Arabic headers. It skips hidden rows and blank names. Use plain text in the name fields.

Review the proposed usernames and uncheck any rows to skip. Two people with the same name get different usernames. Names already on the roster start unchecked. Select **Create accounts** to generate passwords and start the Excel download. The file contains each selected name, username, password, portal address and original row number. Keep it private and share only each student's own row.

The browser reads the file and sends the selected account details in small batches. Keep the dialog open until the download finishes. Use **Download Excel** again if necessary. If the connection drops, retry the pending batch or download the confirmed accounts. After closing, use **Reset password** for any lost login. The server stores only password hashes. The browser uses [fflate](public/vendor/fflate-LICENSE.txt) to read and write the Excel archive.

**Manage individual accounts**

1. Sign in with the administrator account and choose **Add student**. Set a username and a unique password, or use **Generate password**.
2. Use **Copy login** before choosing **Create account**. Share each login privately. Only a password hash is stored by the application.
3. Use **View lessons** to demonstrate the student dashboard. Each student’s progress is saved to their account.
4. Use **Reset password**, **Disable** or **Delete** to manage the roster. Changes invalidate the affected student's previous session on the next authenticated request. The public GitHub notebooks remain accessible independently of the portal.

## Local development

Use Node.js 24, then run `npm ci`, `npm test` and `npm start`. Open the local address printed by the server. The username is `admin` and the terminal prints a temporary local password. Local accounts, progress and certificate settings stay in the ignored `.local` folder. Tests use a temporary directory.

## Hosting a separate class

Use a Vercel project with a private Blob store connected to production and a sensitive production environment variable named `WORKSHOP_CONFIG`. It contains the JSON returned by `configuration` in [lib/passwords.js](lib/passwords.js). This includes the salted administrator password hash and a random session signing key. Keep the configuration outside source control. Deploy with the Vercel CLI. Rotating the configuration and redeploying invalidates existing sessions. Browser sessions expire after eight hours.

The client uses a same-origin API in [api/workshop.js](api/workshop.js). The private roster uses a single JSON blob for a small workshop with conditional updates. The login throttle is per function instance. For a larger deployment, use a shared rate limiter and managed database. Keep the public notebook paths in the API and the GitHub URLs inside the lessons aligned if you fork this repository.

The browser uses Mozilla PDF.js for document text, pdf-lib for certificate downloads and qrcode-generator for QR codes. Their licenses are in the vendor folder. The interface uses Manrope and Space Grotesk under their respective licenses in `public/`.
