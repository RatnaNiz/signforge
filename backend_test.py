import requests
import sys
import json
import io
from datetime import datetime
from pypdf import PdfWriter

class PDFSignAPITester:
    def __init__(self, base_url="https://digital-sign-8.preview.emergentagent.com"):
        self.base_url = base_url
        self.session = requests.Session()
        self.session.headers.update({'Content-Type': 'application/json'})
        self.tests_run = 0
        self.tests_passed = 0
        self.user_data = None

    def run_test(self, name, method, endpoint, expected_status, data=None, files=None, use_json=True):
        """Run a single API test"""
        url = f"{self.base_url}/api/{endpoint}"
        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            headers = {}
            if files:
                # Don't set Content-Type for multipart/form-data
                pass
            elif use_json:
                headers['Content-Type'] = 'application/json'

            if method == 'GET':
                response = self.session.get(url, headers=headers)
            elif method == 'POST':
                if files:
                    response = self.session.post(url, files=files, data=data, headers=headers)
                else:
                    response = self.session.post(url, json=data, headers=headers)
            elif method == 'DELETE':
                response = self.session.delete(url, headers=headers)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    return success, response.json() if response.content else {}
                except:
                    return success, {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_detail = response.json()
                    print(f"   Error: {error_detail}")
                except:
                    print(f"   Response: {response.text}")
                return False, {}

        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False, {}

    def test_health(self):
        """Test health endpoint"""
        return self.run_test("Health Check", "GET", "health", 200)

    def test_register(self, email, password, name):
        """Test user registration"""
        success, response = self.run_test(
            "User Registration",
            "POST",
            "auth/register",
            200,
            data={"email": email, "password": password, "name": name}
        )
        if success:
            self.user_data = response
        return success, response

    def test_login(self, email, password):
        """Test user login"""
        success, response = self.run_test(
            "User Login",
            "POST",
            "auth/login",
            200,
            data={"email": email, "password": password}
        )
        if success:
            self.user_data = response
        return success, response

    def test_auth_me(self):
        """Test auth session check"""
        return self.run_test("Auth Session Check", "GET", "auth/me", 200)

    def test_logout(self):
        """Test user logout"""
        return self.run_test("User Logout", "POST", "auth/logout", 200)

    def create_test_pdf(self):
        """Create a simple test PDF"""
        writer = PdfWriter()
        # Create a blank page
        from pypdf.generic import RectangleObject
        from pypdf import PageObject
        
        page = PageObject.create_blank_page(width=612, height=792)  # Letter size
        writer.add_page(page)
        
        output = io.BytesIO()
        writer.write(output)
        output.seek(0)
        return output

    def test_upload_pdf(self):
        """Test PDF upload"""
        pdf_data = self.create_test_pdf()
        files = {'file': ('test_document.pdf', pdf_data, 'application/pdf')}
        
        success, response = self.run_test(
            "PDF Upload",
            "POST",
            "documents/upload",
            200,
            files=files,
            use_json=False
        )
        return success, response

    def test_list_documents(self):
        """Test document listing"""
        return self.run_test("List Documents", "GET", "documents", 200)

    def test_get_document(self, doc_id):
        """Test get specific document"""
        return self.run_test(f"Get Document {doc_id}", "GET", f"documents/{doc_id}", 200)

    def test_download_document(self, doc_id):
        """Test document download"""
        url = f"{self.base_url}/api/documents/{doc_id}/download"
        print(f"\n🔍 Testing Document Download...")
        print(f"   URL: {url}")
        
        try:
            response = self.session.get(url)
            self.tests_run += 1
            
            if response.status_code == 200:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                print(f"   Content-Type: {response.headers.get('Content-Type')}")
                print(f"   Content-Length: {len(response.content)} bytes")
                return True, response.content
            else:
                print(f"❌ Failed - Expected 200, got {response.status_code}")
                return False, None
        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False, None

    def test_delete_document(self, doc_id):
        """Test document deletion"""
        return self.run_test(f"Delete Document {doc_id}", "DELETE", f"documents/{doc_id}", 200)

    def test_list_signatures(self):
        """Test signature listing"""
        return self.run_test("List Signatures", "GET", "signatures", 200)

    def test_save_signature(self):
        """Test saving a signature"""
        signature_data = {
            "data": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
            "type": "draw",
            "name": "Test Signature"
        }
        return self.run_test("Save Signature", "POST", "signatures", 200, data=signature_data)

def main():
    print("🚀 Starting PDF Sign API Tests")
    print("=" * 50)
    
    tester = PDFSignAPITester()
    
    # Test basic health
    tester.test_health()
    
    # Test admin login
    print("\n📋 Testing Admin Authentication")
    success, _ = tester.test_login("admin@example.com", "admin123")
    if not success:
        print("❌ Admin login failed, stopping tests")
        return 1
    
    # Test auth session
    tester.test_auth_me()
    
    # Test document operations
    print("\n📄 Testing Document Operations")
    upload_success, upload_response = tester.test_upload_pdf()
    doc_id = None
    if upload_success and 'id' in upload_response:
        doc_id = upload_response['id']
        print(f"   Uploaded document ID: {doc_id}")
        
        # Test document listing
        tester.test_list_documents()
        
        # Test get document
        tester.test_get_document(doc_id)
        
        # Test download document
        tester.test_download_document(doc_id)
        
        # Test delete document
        tester.test_delete_document(doc_id)
    
    # Test signature operations
    print("\n✍️ Testing Signature Operations")
    tester.test_list_signatures()
    tester.test_save_signature()
    
    # Test logout
    print("\n🚪 Testing Logout")
    tester.test_logout()
    
    # Test registration with new user
    print("\n👤 Testing User Registration")
    test_email = f"test_{datetime.now().strftime('%H%M%S')}@example.com"
    reg_success, _ = tester.test_register(test_email, "TestPass123!", "Test User")
    
    if reg_success:
        # Test auth after registration
        tester.test_auth_me()
        
        # Test upload as new user
        upload_success, upload_response = tester.test_upload_pdf()
        if upload_success and 'id' in upload_response:
            new_doc_id = upload_response['id']
            tester.test_list_documents()
            tester.test_delete_document(new_doc_id)
    
    # Print final results
    print("\n" + "=" * 50)
    print(f"📊 Test Results: {tester.tests_passed}/{tester.tests_run} passed")
    
    if tester.tests_passed == tester.tests_run:
        print("🎉 All tests passed!")
        return 0
    else:
        print(f"⚠️  {tester.tests_run - tester.tests_passed} tests failed")
        return 1

if __name__ == "__main__":
    sys.exit(main())