from flask import Blueprint, request, jsonify
from config.database import mongo
from utils.jwt_utils import token_required
from bson import ObjectId
from datetime import datetime

skills_bp = Blueprint('skills', __name__)


# ── Transfer credits ──────────────────────────────────────────
@skills_bp.route('/transfer', methods=['POST'])
@token_required
def transfer_credits():
    data     = request.get_json()
    to_id    = data.get('to_user_id')
    amount   = int(data.get('amount', 10))
    reason   = data.get('reason', 'Skill exchange')
    skill    = data.get('skill', '')

    if not to_id:
        return jsonify({'error': 'Recipient required'}), 400
    if amount <= 0:
        return jsonify({'error': 'Amount must be positive'}), 400

    me = mongo.db.users.find_one({'_id': ObjectId(request.user_id)})
    if not me:
        return jsonify({'error': 'User not found'}), 404
    if me.get('skill_credits', 0) < amount:
        return jsonify({'error': f'Insufficient credits (you have {me.get("skill_credits", 0)})'}), 400

    recipient = mongo.db.users.find_one({'_id': ObjectId(to_id)})
    if not recipient:
        return jsonify({'error': 'Recipient not found'}), 404

    # Debit sender, credit recipient
    mongo.db.users.update_one({'_id': ObjectId(request.user_id)}, {'$inc': {'skill_credits': -amount}})
    mongo.db.users.update_one({'_id': ObjectId(to_id)},           {'$inc': {'skill_credits':  amount}})

    # Store transaction with names embedded for fast history display
    tx = {
        'from_id':   request.user_id,
        'to_id':     to_id,
        'from_name': me.get('name', 'Unknown'),
        'to_name':   recipient.get('name', 'Unknown'),
        'amount':    amount,
        'reason':    reason,
        'skill':     skill,
        'created_at': datetime.utcnow(),
    }
    mongo.db.transactions.insert_one(tx)

    # Notify recipient
    try:
        from routes.notifications import create_notification
        create_notification(
            mongo.db, to_id, 'credits_received',
            '💎 Credits Received',
            f"{me.get('name', 'Someone')} sent you {amount} skill credits"
            + (f" for teaching {skill}" if skill else ""),
            {'from_id': request.user_id, 'amount': amount}
        )
    except Exception:
        pass

    return jsonify({
        'message': f'Successfully sent {amount} credits to {recipient.get("name")}',
        'amount':  amount,
    }), 200


# ── Request credits from a partner ───────────────────────────
@skills_bp.route('/request-credits', methods=['POST'])
@token_required
def request_credits():
    """Notify a partner that you are requesting payment for your teaching."""
    data      = request.get_json()
    from_id   = data.get('from_user_id')   # who to request from
    amount    = int(data.get('amount', 10))
    skill     = data.get('skill', '')

    if not from_id:
        return jsonify({'error': 'from_user_id required'}), 400

    me = mongo.db.users.find_one({'_id': ObjectId(request.user_id)})
    if not me:
        return jsonify({'error': 'User not found'}), 404

    try:
        from routes.notifications import create_notification
        create_notification(
            mongo.db, from_id, 'credits_request',
            '💎 Credit Request',
            f"{me.get('name', 'Someone')} is requesting {amount} credits"
            + (f" for teaching {skill}" if skill else ""),
            {'requester_id': request.user_id, 'amount': amount, 'skill': skill}
        )
    except Exception:
        pass

    return jsonify({'message': 'Credit request notification sent'}), 200


# ── Transaction history ───────────────────────────────────────
@skills_bp.route('/transactions', methods=['GET'])
@token_required
def get_transactions():
    uid = request.user_id

    # Support both old-format records (from/to) and new-format (from_id/to_id)
    txs = list(mongo.db.transactions.find({
        '$or': [
            {'from_id': uid}, {'to_id': uid},   # new format
            {'from':    uid}, {'to':    uid},    # old format
        ]
    }).sort('created_at', -1).limit(100))

    result = []
    for t in txs:
        # Determine sender/receiver supporting both field naming conventions
        from_field = t.get('from_id') or t.get('from', '')
        to_field   = t.get('to_id')   or t.get('to',   '')

        is_sender  = (from_field == uid)
        direction  = 'sent' if is_sender else 'received'
        other_id   = to_field if is_sender else from_field

        # Try embedded name first (fast), fall back to DB lookup
        if is_sender:
            other_name = t.get('to_name', '')
        else:
            other_name = t.get('from_name', '')

        if not other_name and other_id:
            try:
                other_user = mongo.db.users.find_one({'_id': ObjectId(other_id)})
                other_name = other_user.get('name', 'Unknown') if other_user else 'Unknown'
            except Exception:
                other_name = 'Unknown'

        created_at = t.get('created_at')
        date_str   = ''
        if created_at:
            try:
                date_str = created_at.strftime('%d %b %Y, %I:%M %p')
            except Exception:
                date_str = str(created_at)[:16]

        result.append({
            'id':           str(t['_id']),
            'direction':    direction,
            'amount':       t.get('amount', 0),
            'reason':       t.get('reason', 'Skill exchange'),
            'skill':        t.get('skill', ''),
            # ── other_user is an OBJECT {name, id} so frontend can navigate ──
            'other_user':   {'name': other_name, 'id': str(other_id)},
            'other_name':   other_name,   # convenience flat field
            'created_at':   date_str,
        })

    return jsonify(result), 200


# ── All skills on platform ────────────────────────────────────
@skills_bp.route('/all', methods=['GET'])
@token_required
def get_all_skills():
    pipeline = [
        {'$unwind': '$skills_have'},
        {'$group': {'_id': '$skills_have', 'count': {'$sum': 1}}},
        {'$sort': {'count': -1}},
    ]
    skills = list(mongo.db.users.aggregate(pipeline))
    return jsonify([{'skill': s['_id'], 'count': s['count']} for s in skills]), 200
