from flask import Flask, render_template, jsonify, request, session, redirect, url_for
import requests
import os
from datetime import datetime, timedelta
import json
from functools import wraps
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'your-secret-key-here')

# API Configuration
STRAVA_CLIENT_ID = os.environ.get('STRAVA_CLIENT_ID')
STRAVA_CLIENT_SECRET = os.environ.get('STRAVA_CLIENT_SECRET')
VESYNC_EMAIL = os.environ.get('VESYNC_EMAIL')
VESYNC_PASSWORD = os.environ.get('VESYNC_PASSWORD')
OPENAI_API_KEY = os.environ.get('OPENAI_API_KEY')

@app.route('/')
def home():
    # Serve the fitness dashboard directly
    with open('fitness-dashboard/index.html', 'r') as f:
        return f.read()

@app.route('/styles.css')
def styles():
    with open('fitness-dashboard/styles.css', 'r') as f:
        response = app.response_class(f.read(), mimetype='text/css')
        return response

@app.route('/app.js')
def app_js():
    with open('fitness-dashboard/app.js', 'r') as f:
        response = app.response_class(f.read(), mimetype='application/javascript')
        return response

@app.route('/manifest.json')
def manifest():
    with open('fitness-dashboard/manifest.json', 'r') as f:
        response = app.response_class(f.read(), mimetype='application/json')
        return response

@app.route('/sw.js')
def service_worker():
    with open('fitness-dashboard/sw.js', 'r') as f:
        response = app.response_class(f.read(), mimetype='application/javascript')
        return response

# Strava Integration
@app.route('/auth/strava')
def strava_auth():
    """Initiate Strava OAuth flow"""
    if not STRAVA_CLIENT_ID:
        return jsonify({'error': 'Strava client ID not configured'}), 400
    
    auth_url = f"https://www.strava.com/oauth/authorize?client_id={STRAVA_CLIENT_ID}&response_type=code&redirect_uri={request.url_root}auth/strava/callback&approval_prompt=force&scope=read,activity:read_all"
    return redirect(auth_url)

@app.route('/auth/strava/callback')
def strava_callback():
    """Handle Strava OAuth callback"""
    code = request.args.get('code')
    if not code:
        return jsonify({'error': 'No authorization code received'}), 400
    
    # Exchange code for access token
    token_url = "https://www.strava.com/oauth/token"
    data = {
        'client_id': STRAVA_CLIENT_ID,
        'client_secret': STRAVA_CLIENT_SECRET,
        'code': code,
        'grant_type': 'authorization_code'
    }
    
    print(f"DEBUG: Exchanging code with Strava...")
    print(f"DEBUG: Client ID: {STRAVA_CLIENT_ID}")
    print(f"DEBUG: Code: {code[:10]}...")
    
    response = requests.post(token_url, data=data)
    print(f"DEBUG: Strava response status: {response.status_code}")
    print(f"DEBUG: Strava response: {response.text}")
    
    if response.status_code == 200:
        token_data = response.json()
        session['strava_access_token'] = token_data['access_token']
        session['strava_refresh_token'] = token_data['refresh_token']
        return redirect('/')
    else:
        error_details = response.json() if response.headers.get('content-type') == 'application/json' else response.text
        return jsonify({'error': 'Failed to exchange code for token', 'details': error_details}), 400

@app.route('/api/strava/activities')
def get_strava_activities():
    """Get recent Strava activities"""
    access_token = session.get('strava_access_token')
    if not access_token:
        return jsonify({'error': 'Not authenticated with Strava'}), 401
    
    headers = {'Authorization': f'Bearer {access_token}'}
    url = 'https://www.strava.com/api/v3/athlete/activities'
    params = {'per_page': 10, 'page': 1}
    
    response = requests.get(url, headers=headers, params=params)
    if response.status_code == 200:
        activities = response.json()
        return jsonify(activities)
    else:
        return jsonify({'error': 'Failed to fetch activities'}), 400

@app.route('/api/strava/stats')
def get_strava_stats():
    """Get Strava athlete stats"""
    access_token = session.get('strava_access_token')
    if not access_token:
        return jsonify({'error': 'Not authenticated with Strava'}), 401
    
    # Get athlete info first
    headers = {'Authorization': f'Bearer {access_token}'}
    athlete_url = 'https://www.strava.com/api/v3/athlete'
    athlete_response = requests.get(athlete_url, headers=headers)
    
    if athlete_response.status_code != 200:
        return jsonify({'error': 'Failed to fetch athlete info'}), 400
    
    athlete = athlete_response.json()
    athlete_id = athlete['id']
    
    # Get athlete stats
    stats_url = f'https://www.strava.com/api/v3/athletes/{athlete_id}/stats'
    stats_response = requests.get(stats_url, headers=headers)
    
    if stats_response.status_code == 200:
        return jsonify(stats_response.json())
    else:
        return jsonify({'error': 'Failed to fetch stats'}), 400

# VeSync Integration
@app.route('/api/vesync/login')
def vesync_login():
    """Login to VeSync and get device data"""
    if not VESYNC_EMAIL or not VESYNC_PASSWORD:
        return jsonify({'error': 'VeSync credentials not configured'}), 400
    
    try:
        from pyvesync import VeSync
        from pyvesync.helpers import Helpers
        
        manager = VeSync(VESYNC_EMAIL, VESYNC_PASSWORD, 'America/New_York')
        login_result = manager.login()
        
        if not login_result:
            return jsonify({'error': 'VeSync login failed'}), 400
        
        # Get raw device list to find scales manually
        response, _ = Helpers.call_api('/cloud/v1/deviceManaged/devices', 'post',
                                     json_object=Helpers.req_body(manager, 'devicelist'))
        
        scale_data = []
        
        if Helpers.code_check(response) and 'result' in response and 'list' in response['result']:
            devices = response['result']['list']
            
            # Look for scale devices manually since pyvesync doesn't support them
            for device in devices:
                device_type = device.get('type', '').lower()
                device_name = device.get('deviceName', '')
                connection_status = device.get('connectionStatus', 'offline')
                
                # Check if this is a scale device
                if 'scale' in device_type or 'scale' in device_name.lower():
                    scale_info = {
                        'device_name': device_name,
                        'device_type': device.get('deviceType', 'Unknown'),
                        'connection_status': connection_status,
                        'device_status': device.get('deviceStatus', 'unknown'),
                        'connection_type': device.get('connectionType', 'unknown'),
                        'mac_id': device.get('macID', ''),
                        'setup_date': device.get('deviceFirstSetupTime', ''),
                        'weight': None,  # BT scales don't provide real-time data via API
                        'bmi': None,
                        'body_fat': None,
                        'last_update': None,
                        'note': 'Bluetooth scale - data synced via VeSync mobile app'
                    }
                    
                    # Check if scale is online and try to get recent data
                    if connection_status == 'online':
                        # For Bluetooth scales, weight data is typically stored in the app
                        # and not accessible via API in real-time
                        scale_info['note'] = 'Scale found but weight data requires mobile app sync'
                    else:
                        scale_info['note'] = 'Scale offline - ensure it\'s connected and synced with VeSync app'
                    
                    scale_data.append(scale_info)
        
        # Also check regular manager.scales in case future versions support it
        manager.update()
        for scale in manager.scales:
            scale.update()
            scale_data.append({
                'device_name': scale.device_name,
                'weight': getattr(scale, 'weight', None),
                'bmi': getattr(scale, 'bmi', None),
                'body_fat': getattr(scale, 'body_fat', None),
                'last_update': getattr(scale, 'last_update', None),
                'note': 'Supported scale device'
            })
        
        session['vesync_logged_in'] = True
        return jsonify({
            'scales': scale_data,
            'total_devices': len(response.get('result', {}).get('list', [])) if response else 0
        })
        
    except Exception as e:
        print(f"VeSync error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': f'VeSync login failed: {str(e)}'}), 400

# ChatGPT Integration
@app.route('/api/chatgpt/insights', methods=['POST'])
def get_chatgpt_insights():
    """Generate AI insights using ChatGPT"""
    if not OPENAI_API_KEY:
        return jsonify({'error': 'OpenAI API key not configured'}), 400
    
    data = request.json
    user_data = data.get('data', {})
    
    print(f"DEBUG: ChatGPT insights request received")
    print(f"DEBUG: User data keys: {list(user_data.keys())}")
    
    try:
        headers = {
            'Authorization': f'Bearer {OPENAI_API_KEY}',
            'Content-Type': 'application/json'
        }
        
        # Simplified prompt for better results
        activity_count = len(user_data.get('activities', []))
        goals_count = len(user_data.get('goals', []))
        
        prompt = f"""
        I'm a fitness enthusiast with {activity_count} logged activities and {goals_count} goals.
        
        Please provide 2-3 brief, actionable fitness insights and recommendations.
        Keep it conversational and motivating.
        """
        
        payload = {
            'model': 'gpt-4o-mini',  # Updated to current model
            'messages': [
                {'role': 'system', 'content': 'You are a helpful fitness coach providing personalized insights.'},
                {'role': 'user', 'content': prompt}
            ],
            'max_tokens': 200,
            'temperature': 0.7
        }
        
        print(f"DEBUG: Sending request to OpenAI...")
        response = requests.post('https://api.openai.com/v1/chat/completions', 
                               headers=headers, json=payload)
        
        print(f"DEBUG: OpenAI response status: {response.status_code}")
        print(f"DEBUG: OpenAI response: {response.text[:200]}...")
        
        if response.status_code == 200:
            result = response.json()
            insight = result['choices'][0]['message']['content']
            return jsonify({'insight': insight})
        else:
            error_data = response.json() if response.headers.get('content-type', '').startswith('application/json') else response.text
            print(f"DEBUG: OpenAI error: {error_data}")
            return jsonify({'error': 'Failed to generate insights', 'details': error_data}), 400
    except Exception as e:
        print(f"DEBUG: Exception: {str(e)}")
        return jsonify({'error': f'ChatGPT request failed: {str(e)}'}), 400

@app.route('/api/chatgpt/voice', methods=['POST'])
def process_voice_with_chatgpt():
    """Process voice input using ChatGPT"""
    if not OPENAI_API_KEY:
        return jsonify({'error': 'OpenAI API key not configured'}), 400
    
    data = request.json
    voice_text = data.get('text', '')
    
    try:
        headers = {
            'Authorization': f'Bearer {OPENAI_API_KEY}',
            'Content-Type': 'application/json'
        }
        
        prompt = f"""
        The user said: "{voice_text}"
        
        This is in the context of a fitness tracking app. Extract any fitness-related information 
        and format it as a structured response. If they mentioned a workout, extract:
        - Activity type
        - Duration
        - Intensity (if mentioned)
        - Any other relevant details
        
        Respond in JSON format.
        """
        
        payload = {
            'model': 'gpt-3.5-turbo',
            'messages': [
                {'role': 'system', 'content': 'Extract fitness data from user speech and return structured JSON.'},
                {'role': 'user', 'content': prompt}
            ],
            'max_tokens': 200
        }
        
        response = requests.post('https://api.openai.com/v1/chat/completions', 
                               headers=headers, json=payload)
        
        if response.status_code == 200:
            result = response.json()
            processed_text = result['choices'][0]['message']['content']
            return jsonify({'processed_text': processed_text, 'original_text': voice_text})
        else:
            return jsonify({'error': 'Failed to process voice input'}), 400
    except Exception as e:
        return jsonify({'error': f'Voice processing failed: {str(e)}'}), 400

# Test OpenAI API endpoint
@app.route('/api/test-openai')
def test_openai():
    """Test OpenAI API with a simple request"""
    if not OPENAI_API_KEY:
        return jsonify({'error': 'OpenAI API key not configured'}), 400
    
    try:
        headers = {
            'Authorization': f'Bearer {OPENAI_API_KEY}',
            'Content-Type': 'application/json'
        }
        
        payload = {
            'model': 'gpt-4o-mini',
            'messages': [
                {'role': 'user', 'content': 'Say hello in one word.'}
            ],
            'max_tokens': 10
        }
        
        response = requests.post('https://api.openai.com/v1/chat/completions', 
                               headers=headers, json=payload)
        
        return jsonify({
            'status_code': response.status_code,
            'response': response.text,
            'success': response.status_code == 200
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 400

# API Status endpoint
@app.route('/api/status')
def api_status():
    """Check which APIs are configured and authenticated"""
    status = {
        'strava': {
            'configured': bool(STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET),
            'authenticated': 'strava_access_token' in session
        },
        'vesync': {
            'configured': bool(VESYNC_EMAIL and VESYNC_PASSWORD),
            'authenticated': session.get('vesync_logged_in', False)
        },
        'openai': {
            'configured': bool(OPENAI_API_KEY)
        }
    }
    return jsonify(status)

if __name__ == '__main__':
    app.run(debug=True)